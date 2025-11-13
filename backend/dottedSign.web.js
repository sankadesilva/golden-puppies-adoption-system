import { webMethod, Permissions } from 'wix-web-module';
import wixSecretsBackend from 'wix-secrets-backend';
import wixData from 'wix-data';
import { contacts } from 'wix-crm-backend';

// Correct sandbox URLs
const OAUTH_URL = 'https://api.sandbox.dottedsign.com/v1/oauth/token';
const TEMPLATES_LIST_URL = 'https://api.sandbox.dottedsign.com/v1/templates/list';
const QUICK_CREATE_TASK_URL = 'https://api.sandbox.dottedsign.com/v1/sign_tasks/quick_create';
const SHARE_LINK_URL = 'https://api.sandbox.dottedsign.com/v1/sign_tasks/share_link';
const DOWNLOAD_LINK_URL = 'https://api.sandbox.dottedsign.com/v1/sign_tasks/download_link';

// Helper function to check if share link is expired
function isShareLinkExpired(shareLink) {
    try {
        // Extract the JWT token from the share link
        const url = new URL(shareLink);
        const code = url.searchParams.get('code');
        if (!code) return true;

        // Decode the JWT payload (base64 decode the second part)
        const payload = JSON.parse(atob(code.split('.')[1]));
        const expiredAt = payload.expired_at * 1000; // Convert to milliseconds

        // Check if expired (with 5 minute buffer)
        return Date.now() > (expiredAt - 300000);
    } catch (error) {
        console.log('Error checking share link expiration:', error);
        return true; // Assume expired if we can't parse
    }
}

export const generateSigningLink = webMethod(
    Permissions.SiteMember,
    async (requestId) => {
        try {
            if (!requestId) throw new Error('Missing requestId.');

            // 1. Load the adoption request
            const req = await wixData.get('AdoptionRequests', requestId)
                .catch(() => { throw new Error('Adoption request not found.'); });

            // 2. Check if we already have a valid task and share link
            if (req.taskId && req.signLink) {
                console.log('Existing task found, checking share link validity...');

                // Check if share link is still valid
                if (!isShareLinkExpired(req.signLink)) {
                    console.log('Share link is still valid, returning existing link');
                    return {
                        success: true,
                        shareLink: req.signLink,
                        taskId: req.taskId,
                        templateId: req.templateId,
                        templateName: req.templateName,
                        message: 'Using existing signing link',
                        isExisting: true
                    };
                } else {
                    console.log('Share link expired, will create new share link for existing task');
                }
            }

            // 3. Fetch DottedSign creds
            const clientId = await wixSecretsBackend.getSecret('client_id');
            const clientSecret = await wixSecretsBackend.getSecret('client_secret');

            if (!clientId || !clientSecret) {
                throw new Error('DottedSign credentials not configured.');
            }

            // 4. Get OAuth token
            const tokenRes = await fetch(OAUTH_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                body: new URLSearchParams({
                    grant_type: 'client_credentials',
                    client_id: clientId,
                    client_secret: clientSecret
                }).toString()
            });

            if (!tokenRes.ok) {
                const errorText = await tokenRes.text();
                throw new Error(`DottedSign auth failed. Status: ${tokenRes.status}, Response: ${errorText}`);
            }

            const tokenData = await tokenRes.json();
            const { access_token: token } = tokenData;
            if (!token) throw new Error('DottedSign auth failed - no access token received.');

            console.log('OAuth authentication successful');

            // 5. Find or create CRM contact
            let contactId = req.memberId;
            let contact;
            const options = { suppressAuth: true };

            if (contactId) {
                contact = await contacts.getContact(contactId, options)
                    .catch(() => null);
            }
            if (!contact) {
                if (!req.email) throw new Error('No email found for contact creation.');
                const contactInfo = {
                    name: {
                        first: req.firstName || '',
                        last: req.lastName || ''
                    },
                    emails: [{ email: req.email }]
                };
                const resolved = await contacts.appendOrCreateContact(contactInfo);
                contactId = resolved.contactId;
                contact = await contacts.getContact(contactId, options);
            }
            if (!contact) throw new Error('CRM contact not found or created.');

            // Extract signer info
            const email = contact.primaryInfo?.email || contact.info?.emails?.[0]?.email || req.email || '';
            const firstName = contact.info?.name?.first || req.firstName || 'User';
            const lastName = contact.info?.name?.last || req.lastName || '';

            if (!email) throw new Error('Contact email is required for signing.');

            const signerName = `${firstName} ${lastName}`.trim() || 'User';

            console.log('Contact info extracted:', { email, name: signerName });

            let taskId = req.taskId; // Use existing task ID if available
            let templateId = req.templateId;
            let templateToUse = null;

            // 6. Only create new task if we don't have one
            if (!taskId) {
                console.log('Creating new task...');

                // Get template list
                const templatesRes = await fetch(TEMPLATES_LIST_URL, {
                    method: 'GET',
                    headers: {
                        'Accept': 'application/json',
                        'Authorization': `Bearer ${token}`
                    }
                });

                if (!templatesRes.ok) {
                    const errorText = await templatesRes.text();
                    throw new Error(`Failed to get templates. Status: ${templatesRes.status}, Response: ${errorText}`);
                }

                const templatesData = await templatesRes.json();
                console.log('Templates response:', templatesData);

                // Find the right template
                const templateName = 'Puppy Bill of Sale';
                const templates = templatesData?.templates || templatesData?.data?.templates || [];

                console.log(`Looking for template: "${templateName}"`);
                console.log('Available templates:', templates.map(t => ({
                    id: t.template_id,
                    name: t.file_name
                })));

                const targetTemplate = templates.find(t =>
                    t.file_name && t.file_name.toLowerCase().includes(templateName.toLowerCase())
                );

                if (!targetTemplate) {
                    console.log('Template not found by name, using first available template');
                    if (templates.length === 0) {
                        throw new Error('No templates found. Please create a template in DottedSign first.');
                    }
                    const firstTemplate = templates[0];
                    console.log(`Using template: "${firstTemplate.file_name}" (ID: ${firstTemplate.template_id})`);
                } else {
                    console.log(`Found template: "${targetTemplate.file_name}" (ID: ${targetTemplate.template_id})`);
                }

                templateToUse = targetTemplate || templates[0];
                templateId = templateToUse.template_id;

                // Create new task
                const taskData = {
                    template_id: templateId,
                    file_name: `Puppy Bill of Sale – ${signerName}`,
                    start: true,
                    task_setting: {
                        deadline: Math.floor(Date.now() / 1000) + (7 * 24 * 60 * 60), // 7 days from now
                        forget_remind: true,
                        expire_remind: true,
                        remind_days_before_expire: 1,
                        message: 'Please review and sign the puppy bill of sale.',
                        completed_message: 'Thank you for signing the puppy bill of sale.',
                        receiver_lang: 'en'
                    },
                    stages: [{
                        email: email,
                        name: signerName
                    }]
                };

                console.log('Quick creating task with template ID:', templateId);
                console.log('Task data:', JSON.stringify(taskData, null, 2));

                const taskRes = await fetch(QUICK_CREATE_TASK_URL, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify(taskData)
                });

                console.log('Task creation response status:', taskRes.status);

                if (!taskRes.ok) {
                    const errorText = await taskRes.text();
                    console.error('Task creation error:', errorText);
                    throw new Error(`Failed to create task. Status: ${taskRes.status}, Response: ${errorText}`);
                }

                const taskJson = await taskRes.json();
                console.log('Task creation response:', taskJson);

                taskId = taskJson?.data?.task_id || taskJson?.task_id || taskJson?.task?.id || taskJson?.id;
                if (!taskId) {
                    console.error('Task response structure:', JSON.stringify(taskJson, null, 2));
                    throw new Error('Failed to create task - no task ID received.');
                }

                console.log('New task created successfully, task ID:', taskId);
            } else {
                console.log('Using existing task ID:', taskId);
            }

            // 7. Get Share Link (new or refreshed)
            console.log('Getting share link...');

            const shareParams = new URLSearchParams({
                task_ids: taskId,
                email: email,
                expires_in: '172800', // 48 hours in seconds
                redirect_url: 'https://www.goldenpuppies.com/account/adoption-details'
            });

            const shareUrl = `${SHARE_LINK_URL}?${shareParams.toString()}`;
            console.log('Share link URL:', shareUrl);

            const shareRes = await fetch(shareUrl, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            });

            console.log('Share link response status:', shareRes.status);

            if (!shareRes.ok) {
                const errorText = await shareRes.text();
                console.error('Share link error:', errorText);
                throw new Error(`Failed to get share link. Status: ${shareRes.status}, Response: ${errorText}`);
            }

            const shareJson = await shareRes.json();
            console.log('Share link response:', shareJson);

            const shareLink = shareJson?.share_link || shareJson?.link || shareJson?.url || shareJson?.data?.share_link;
            if (!shareLink) {
                console.error('Share link response structure:', JSON.stringify(shareJson, null, 2));
                throw new Error('Failed to get share link - no link received.');
            }

            console.log('Share link generated successfully:', shareLink);

            // 8. Update database
            const updatedRequest = {
                ...req,
                signLink: shareLink,
                taskId: taskId,
                templateName: templateToUse?.file_name || req.templateName,
                templateId: templateId,
                lastUpdated: new Date(),
                shareLinkExpiresAt: new Date(Date.now() + (48 * 60 * 60 * 1000)) // 48 hours from now
            };

            await wixData.update('AdoptionRequests', updatedRequest);
            console.log('Information saved to database');

            return {
                success: true,
                shareLink: shareLink,
                taskId: taskId,
                templateId: templateId,
                templateName: templateToUse?.file_name || req.templateName,
                message: req.taskId ? 'Share link refreshed successfully' : 'Signing link generated successfully',
                isNewTask: !req.taskId,
                expiresAt: new Date(Date.now() + (48 * 60 * 60 * 1000))
            };

        } catch (error) {
            console.error('generateSigningLink error:', error.message);
            return {
                success: false,
                error: error.message
            };
        }
    }
);
export const generateSigningLinkAdmin = webMethod(
    Permissions.SiteMember,
    async (requestId, templateId) => {
        try {
            if (!requestId) throw new Error('Missing requestId.');

            // 1. Load the adoption request
            const req = await wixData.get('AdoptionRequests', requestId)
                .catch(() => { throw new Error('Adoption request not found.'); });

            // 2. Check if we already have a valid task and share link
            if (req.taskId && req.signLink) {
                console.log('Existing task found, checking share link validity...');

                // Check if share link is still valid
                if (!isShareLinkExpired(req.signLink)) {
                    console.log('Share link is still valid, returning existing link');
                    return {
                        success: true,
                        shareLink: req.signLink,
                        taskId: req.taskId,
                        templateId: req.templateId,
                        templateName: req.templateName,
                        message: 'Using existing signing link',
                        isExisting: true
                    };
                } else {
                    console.log('Share link expired, will create new share link for existing task');
                }
            }

            // 3. Fetch DottedSign creds
            const clientId = await wixSecretsBackend.getSecret('client_id');
            const clientSecret = await wixSecretsBackend.getSecret('client_secret');

            if (!clientId || !clientSecret) {
                throw new Error('DottedSign credentials not configured.');
            }

            // 4. Get OAuth token
            const tokenRes = await fetch(OAUTH_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                body: new URLSearchParams({
                    grant_type: 'client_credentials',
                    client_id: clientId,
                    client_secret: clientSecret
                }).toString()
            });

            if (!tokenRes.ok) {
                const errorText = await tokenRes.text();
                throw new Error(`DottedSign auth failed. Status: ${tokenRes.status}, Response: ${errorText}`);
            }

            const tokenData = await tokenRes.json();
            const { access_token: token } = tokenData;
            if (!token) throw new Error('DottedSign auth failed - no access token received.');

            console.log('OAuth authentication successful');

            // 5. Find or create CRM contact
            let contactId = req.memberId;
            let contact;
            const options = { suppressAuth: true };

            if (contactId) {
                contact = await contacts.getContact(contactId, options)
                    .catch(() => null);
            }
            if (!contact) {
                if (!req.email) throw new Error('No email found for contact creation.');
                const contactInfo = {
                    name: {
                        first: req.firstName || '',
                        last: req.lastName || ''
                    },
                    emails: [{ email: req.email }]
                };
                const resolved = await contacts.appendOrCreateContact(contactInfo);
                contactId = resolved.contactId;
                contact = await contacts.getContact(contactId, options);
            }
            if (!contact) throw new Error('CRM contact not found or created.');

            // Extract signer info
            const email = contact.primaryInfo?.email || contact.info?.emails?.[0]?.email || req.email || '';
            const firstName = contact.info?.name?.first || req.firstName || 'User';
            const lastName = contact.info?.name?.last || req.lastName || '';

            if (!email) throw new Error('Contact email is required for signing.');

            const signerName = `${firstName} ${lastName}`.trim() || 'User';

            console.log('Contact info extracted:', { email, name: signerName });

            let taskId = req.taskId; // Use existing task ID if available
            let templateToUse = null; // Declare templateToUse at function level

            // 6. Only create new task if we don't have one
            if (!taskId) {
                console.log('Creating new task...');

                // Use the provided template ID
                if (!templateId) {
                    throw new Error('Template ID is required to create a signing task.');
                }

                console.log(`Using provided template ID: ${templateId}`);

                // Get template details to understand the stages
                const templatesRes = await fetch(TEMPLATES_LIST_URL, {
                    method: 'GET',
                    headers: {
                        'Accept': 'application/json',
                        'Authorization': `Bearer ${token}`
                    }
                });

                if (!templatesRes.ok) {
                    const errorText = await templatesRes.text();
                    throw new Error(`Failed to get template details. Status: ${templatesRes.status}, Response: ${errorText}`);
                }

                const templatesData = await templatesRes.json();
                const templates = templatesData?.templates || templatesData?.data?.templates || [];

                // Find the template by ID
                const templateDetails = templates.find(t => t.template_id === templateId);

                if (!templateDetails) {
                    throw new Error(`Template with ID ${templateId} not found.`);
                }

                console.log(`Template details:`, templateDetails);
                const templateToUse = templateDetails;
                // Create stages array based on template structure
                // For now, we'll create stages for each stage in the template
                // You may need to adjust this based on your specific template structure
                const stages = [];
                console.log(templateDetails);

                // If template has stages defined, use them
                if (templateDetails.details && Array.isArray(templateDetails.details)) {
                    templateDetails.details.forEach((stage, index) => {
                        if (index === 0) {
                            // First stage - Seller signing

                            stages.push({
                                email: 'victormcshan@gmail.com', // Replace with actual admin email
                                name: 'Seller'
                            });
                        } else {
                            // Additional stages - you may need to adjust these based on your template
                            stages.push({
                                email: email,
                                name: signerName
                            });
                        }
                    });
                } else {
                    // Default to single stage if template doesn't specify stages
                    stages.push({
                        email: email,
                        name: signerName
                    });
                }

                console.log(`Creating task with ${stages.length} stages:`, stages);

                // Create new task
                const taskData = {
                    template_id: templateId,
                    file_name: `Puppy Bill of Sale – ${signerName}`,
                    start: true,
                    task_setting: {
                        deadline: Math.floor(Date.now() / 1000) + (7 * 24 * 60 * 60), // 7 days from now
                        forget_remind: true,
                        expire_remind: true,
                        remind_days_before_expire: 1,
                        message: 'Please review and sign the puppy bill of sale.',
                        completed_message: 'Thank you for signing the puppy bill of sale.',
                        receiver_lang: 'en'
                    },
                    stages: stages
                };

                console.log('Quick creating task with template ID:', templateId);
                console.log('Task data:', JSON.stringify(taskData, null, 2));

                const taskRes = await fetch(QUICK_CREATE_TASK_URL, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify(taskData)
                });

                console.log('Task creation response status:', taskRes.status);

                if (!taskRes.ok) {
                    const errorText = await taskRes.text();
                    console.error('Task creation error:', errorText);
                    throw new Error(`Failed to create task. Status: ${taskRes.status}, Response: ${errorText}`);
                }

                const taskJson = await taskRes.json();
                console.log('Task creation response:', taskJson);

                taskId = taskJson?.data?.task_id || taskJson?.task_id || taskJson?.task?.id || taskJson?.id;
                if (!taskId) {
                    console.error('Task response structure:', JSON.stringify(taskJson, null, 2));
                    throw new Error('Failed to create task - no task ID received.');
                }

                console.log('New task created successfully, task ID:', taskId);
            } else {
                console.log('Using existing task ID:', taskId);
                // If we have an existing task, set templateToUse from the request
                templateToUse = {
                    template_id: req.templateId,
                    file_name: req.templateName || ''
                };
            }

            // 7. Get Share Link (new or refreshed)
            console.log('Getting share link...');

            const shareParams = new URLSearchParams({
                task_ids: taskId,
                email: 'victormcshan@gmail.com',
                expires_in: '172800', // 48 hours in seconds
                redirect_url: 'https://www.goldenpuppies.com/account/adoption-details'
            });

            const shareUrl = `${SHARE_LINK_URL}?${shareParams.toString()}`;
            console.log('Share link URL:', shareUrl);

            const shareRes = await fetch(shareUrl, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            });

            console.log('Share link response status:', shareRes.status);
            
            if (!shareRes.ok) {
                const errorText = await shareRes.text();
                console.error('Share link error:', errorText);
                throw new Error(`Failed to get share link. Status: ${shareRes.status}, Response: ${errorText}`);
            }

            const shareJson = await shareRes.json();
            console.log('Share link response:', shareJson);

            const shareLink = shareJson?.share_link || shareJson?.link || shareJson?.url || shareJson?.data?.share_link;
            if (!shareLink) {
                console.error('Share link response structure:', JSON.stringify(shareJson, null, 2));
                throw new Error('Failed to get share link - no link received.');
            }

            console.log('Share link generated successfully:', shareLink);

            // 8. Update database
            const updatedRequest = {
                ...req,
                signLink: shareLink,
                taskId: taskId,
                templateName: templateToUse?.file_name || req.templateName,
                templateId: templateId,
                lastUpdated: new Date(),
                shareLinkExpiresAt: new Date(Date.now() + (48 * 60 * 60 * 1000)) // 48 hours from now
            };
            console.log(updatedRequest);
            await wixData.update('AdoptionRequests', updatedRequest);
            console.log('Information saved to database');

            return {
                success: true,
                shareLink: shareLink,
                taskId: taskId,
                templateId: templateId,
                templateName: templateToUse?.file_name || req.templateName,
                message: req.taskId ? 'Share link refreshed successfully' : 'Signing link generated successfully',
                isNewTask: !req.taskId,
                expiresAt: new Date(Date.now() + (48 * 60 * 60 * 1000))
            };

        } catch (error) {
            console.error('generateSigningLink error:', error.message);
            return {
                success: false,
                error: error.message
            };
        }
    }
);
// Optional: Additional helper functions for future use

/**
 * Check the status of a signing task
 * @param {string} taskId - The DottedSign task ID
 * @param {string} token - OAuth access token
 * @returns {Promise<string>} Task status
 */
export const checkTaskStatus = webMethod(
    Permissions.SiteMember,
    async (taskId) => {
        try {
            const clientId = await wixSecretsBackend.getSecret('client_id');
            const clientSecret = await wixSecretsBackend.getSecret('client_secret');

            // Get OAuth token
            const tokenRes = await fetch(OAUTH_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    grant_type: 'client_credentials',
                    client_id: clientId,
                    client_secret: clientSecret
                }).toString()
            });

            const tokenData = await tokenRes.json();
            const token = tokenData.access_token;

            const statusRes = await fetch(`https://api.sandbox.dottedsign.com/v1/sign_tasks/${taskId}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            const statusData = await statusRes.json();
            return statusData?.task?.status || 'unknown';
        } catch (error) {
            console.error('checkTaskStatus error:', error);
            return 'error';
        }
    }
);

/**
 * Get all tasks for a specific request
 * @param {string} requestId - The adoption request ID
 * @returns {Promise<Object>} Task information
 */
export const getRequestTasks = webMethod(
    Permissions.SiteMember,
    async (requestId) => {
        try {
            const req = await wixData.get('AdoptionRequests', requestId);
            return {
                success: true,
                taskId: req.taskId,
                templateId: req.templateId,
                templateName: req.templateName,
                signLink: req.signLink,
                shareLinkExpiresAt: req.shareLinkExpiresAt,
                lastUpdated: req.lastUpdated
            };
        } catch (error) {
            return {
                success: false,
                error: error.message
            };
        }
    }
);

/**
 * Get available DottedSign templates for admin dropdown
 * @returns {Promise<Object>} Templates list
 */
export const getTemplates = webMethod(
    Permissions.Admin,
    async () => {
        try {
            // Get OAuth token
            const clientId = await wixSecretsBackend.getSecret('client_id');
            const clientSecret = await wixSecretsBackend.getSecret('client_secret');

            if (!clientId || !clientSecret) {
                throw new Error('DottedSign credentials not configured.');
            }

            const tokenRes = await fetch(OAUTH_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                body: new URLSearchParams({
                    grant_type: 'client_credentials',
                    client_id: clientId,
                    client_secret: clientSecret
                }).toString()
            });

            if (!tokenRes.ok) {
                const errorText = await tokenRes.text();
                throw new Error(`DottedSign auth failed. Status: ${tokenRes.status}, Response: ${errorText}`);
            }

            const tokenData = await tokenRes.json();
            const { access_token: token } = tokenData;
            if (!token) throw new Error('DottedSign auth failed - no access token received.');

            // Get templates list with proper parameters
            const templatesUrl = `${TEMPLATES_LIST_URL}?page=1&per_page=10&order_by=desc&sort_type=updated_at`;
            const templatesRes = await fetch(templatesUrl, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!templatesRes.ok) {
                const errorText = await templatesRes.text();
                throw new Error(`Failed to get templates. Status: ${templatesRes.status}, Response: ${errorText}`);
            }

            const templatesData = await templatesRes.json();
            console.log('Templates API response:', templatesData);

            // Handle different possible response structures
            const templates = templatesData?.templates || templatesData?.data?.templates || templatesData?.data || [];

            return {
                success: true,
                templates: templates.map(t => ({
                    id: t.template_id || t.id,
                    name: t.file_name || t.name || t.title,
                    description: t.description || ''
                }))
            };

        } catch (error) {
            console.error('Error getting templates:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }
);

/**
 * Get download link for a completed task
 * @param {string} taskId - The DottedSign task ID
 * @param {string} fileTypes - Comma-separated file types (default: 'source_file')
 * @returns {Promise<Object>} Download link information
 */
export const getTaskDownloadLink = webMethod(
    Permissions.Admin,
    async (taskId, fileTypes = 'task') => {
        try {
            if (!taskId) {
                throw new Error('Task ID is required');
            }

            // Get OAuth token
            const clientId = await wixSecretsBackend.getSecret('client_id');
            const clientSecret = await wixSecretsBackend.getSecret('client_secret');

            if (!clientId || !clientSecret) {
                throw new Error('DottedSign credentials not configured.');
            }

            const tokenRes = await fetch(OAUTH_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                body: new URLSearchParams({
                    grant_type: 'client_credentials',
                    client_id: clientId,
                    client_secret: clientSecret
                }).toString()
            });

            if (!tokenRes.ok) {
                const errorText = await tokenRes.text();
                throw new Error(`DottedSign auth failed. Status: ${tokenRes.status}, Response: ${errorText}`);
            }

            const tokenData = await tokenRes.json();
            const { access_token: token } = tokenData;
            if (!token) throw new Error('DottedSign auth failed - no access token received.');

            // Get download link
            const downloadParams = new URLSearchParams({
                task_id: taskId,
                file_types: fileTypes
            });

            const downloadUrl = `${DOWNLOAD_LINK_URL}?${downloadParams.toString()}`;
            console.log('Download link URL:', downloadUrl);

            const downloadRes = await fetch(downloadUrl, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            });

            console.log('Download link response status:', downloadRes.status);

            if (!downloadRes.ok) {
                const errorText = await downloadRes.text();
                console.error('Download link error:', errorText);
                throw new Error(`Failed to get download link. Status: ${downloadRes.status}, Response: ${errorText}`);
            }

            const downloadJson = await downloadRes.json();
            console.log('Download link response:', downloadJson);
            console.log('Download link response.data:', downloadJson?.data);

            // The API returns an object with file type as keys (e.g., {task: "url", source_file: "url"})
            // Extract the download link from the data object
            // The structure is: { data: { task: "url", source_file: "url", ... } }
            const downloadLink = downloadJson?.data;

            if (!downloadLink) {
                console.error('Download link response structure:', JSON.stringify(downloadJson, null, 2));
                throw new Error('Failed to get download link - no data received.');
            }

            console.log('Download link object:', downloadLink);
            console.log('Download link object keys:', Object.keys(downloadLink));

            // Return the entire data object so frontend can extract the specific file type URL
            return {
                success: true,
                downloadLink: downloadLink, // This is an object like {task: "url", source_file: "url"}
                taskId: taskId,
                fileTypes: fileTypes
            };

        } catch (error) {
            console.error('getTaskDownloadLink error:', error.message);
            return {
                success: false,
                error: error.message
            };
        }
    }
);
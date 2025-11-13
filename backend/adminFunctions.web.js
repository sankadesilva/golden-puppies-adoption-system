import { webMethod, Permissions } from 'wix-web-module';
import wixData from 'wix-data';
import wixSecretsBackend from 'wix-secrets-backend';
import { triggeredEmails, contacts } from 'wix-crm-backend';
import { mediaManager } from 'wix-media-backend';

// DottedSign API URLs
const OAUTH_URL = 'https://api.sandbox.dottedsign.com/v1/oauth/token';
const TEMPLATES_LIST_URL = 'https://api.sandbox.dottedsign.com/v1/templates/list';

// Email function for sending triggered emails
async function sendTriggeredEmail(emailId, contactId, subject, body) {
    try {
        const options = {
            variables: {
                subject: subject,
                body: body
            }
        };
        await triggeredEmails.emailContact(emailId, contactId, options);
        console.log('Email sent successfully');
    } catch (error) {
        console.error('Error sending email:', error);
    }
}

/**
 * Get all adoption requests with puppy and member details
 */
export const getAdoptionRequests = webMethod(
    Permissions.Admin,
    async () => {
        try {
            const requests = await wixData.query('AdoptionRequests').find();

            return {
                success: true,
                requests: requests.items
            };
        } catch (error) {
            console.error('Error getting adoption requests:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }
);

/**
 * Get available DottedSign templates for dropdown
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
 * Update adoption request status
 */
export const updateAdoptionRequestStatus = webMethod(
    Permissions.Admin,
    async (requestId, status, availability, additionalData = {}) => {
        try {
            // Get existing item first
            const existingRequest = await wixData.get('AdoptionRequests', requestId);
            if (!existingRequest) {
                throw new Error('Adoption request not found');
            }

            // Update the existing item with new data
            const updatedRequest = {
                ...existingRequest,
                status: status,
                availability: availability,
                statusUpdatedAt: new Date(),
                ...additionalData
            };

            await wixData.update('AdoptionRequests', updatedRequest);

            return {
                success: true,
                message: 'Status updated successfully'
            };
        } catch (error) {
            console.error('Error updating adoption request status:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }
);

/**
 * Update puppy availability status
 */
export const updatePuppyAvailability = webMethod(
    Permissions.Admin,
    async (puppyId, availability) => {
        try {
            // Get existing puppy first from Properties collection
            const existingPuppy = await wixData.get('Properties', puppyId);
            if (!existingPuppy) {
                throw new Error('Puppy not found');
            }

            // Update the existing puppy with new availability
            const updatedPuppy = {
                ...existingPuppy,
                availability: availability,
                _updatedDate: new Date()
            };

            await wixData.update('Properties', updatedPuppy);

            return {
                success: true,
                message: 'Puppy availability updated successfully'
            };
        } catch (error) {
            console.error('Error updating puppy availability:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }
);

/**
 * Add admin note to adoption request
 */
export const addAdminNote = webMethod(
    Permissions.Admin,
    async (requestId, note, noteType = 'general') => {
        try {
            // Get existing request first
            const existingRequest = await wixData.get('AdoptionRequests', requestId);
            if (!existingRequest) {
                throw new Error('Adoption request not found');
            }

            // Prepare the new note
            const newNote = {
                note: note,
                type: noteType,
                createdAt: new Date(),
                createdBy: 'admin' // You might want to get actual admin user ID
            };

            // Get existing adminNotes array or create new one
            const existingNotes = existingRequest.adminNotes || [];
            const updatedNotes = [...existingNotes, newNote];

            // Update the existing request with new note
            const updatedRequest = {
                ...existingRequest,
                adminNotes: updatedNotes
            };

            await wixData.update('AdoptionRequests', updatedRequest);

            return {
                success: true,
                message: 'Note added successfully'
            };
        } catch (error) {
            console.error('Error adding admin note:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }
);

/**
 * Get adoption request details with full information
 */
export const getAdoptionRequestDetails = webMethod(
    Permissions.Admin,
    async (requestId) => {
        try {
            const request = await wixData.get('AdoptionRequests', requestId);

            if (!request) {
                throw new Error('Adoption request not found');
            }

            return {
                success: true,
                request: request
            };
        } catch (error) {
            console.error('Error getting adoption request details:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }
);

/**
 * Reject contract and create new task
 */
export const rejectContractAndCreateNew = webMethod(
    Permissions.Admin,
    async (requestId, rejectionNote) => {
        try {
            // Get existing request first
            const existingRequest = await wixData.get('AdoptionRequests', requestId);
            if (!existingRequest) {
                throw new Error('Adoption request not found');
            }

            // First, add the rejection note
            await addAdminNote(requestId, rejectionNote, 'rejection');

            // Update the existing request with rejection data and clear contract data
            const updatedRequest = {
                ...existingRequest,
                docStatus: 'evaluation',
                statusUpdatedAt: new Date(),
                rejectionNote: rejectionNote,
                rejectedAt: new Date(),
                rejectedBy: 'admin', // You might want to get actual admin user ID
                signLink: null,
                taskId: null,
                templateId: null,
                templateName: null
            };

            await wixData.update('AdoptionRequests', updatedRequest);

            return {
                success: true,
                message: 'Contract rejected and reset for new signing'
            };
        } catch (error) {
            console.error('Error rejecting contract:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }
);

/**
 * Get adoption statistics for admin dashboard
 */
export const getAdoptionStatistics = webMethod(
    Permissions.Admin,
    async () => {
        try {
            const allRequests = await wixData.query('AdoptionRequests').find();
            const allPuppies = await wixData.query('Properties').find();

            const stats = {
                totalRequests: allRequests.items.length,
                evaluationRequests: allRequests.items.filter(r => r.status === 'evaluation').length,
                waitingForSignature: allRequests.items.filter(r => r.status === 'waiting_for_signature').length,
                waitingForContractApproval: allRequests.items.filter(r => r.status === 'waiting_contract_approval').length,
                waitingForPayment: allRequests.items.filter(r => r.status === 'waiting_for_final_payment').length,
                fullPaymentDone: allRequests.items.filter(r => r.status === 'full_payment_done').length,
                completedAdoptions: allRequests.items.filter(r => r.status === 'completed').length,
                availablePuppies: allPuppies.items.filter(p => p.availability === 'Available').length,
                reservedPuppies: allPuppies.items.filter(p => p.availability === 'Reserved').length,
                adoptedPuppies: allPuppies.items.filter(p => p.availability === 'Adopted').length
            };

            return {
                success: true,
                statistics: stats
            };
        } catch (error) {
            console.error('Error getting adoption statistics:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }
);

/**
 * Create a manual adoption request for offline deposits
 */

async function getMemberIdByEmail(email) {
    const results = await wixData.query("Members/FullData")
        .eq("loginEmail", email)
        .find();

    if (results.items.length > 0) {
        const member = results.items[0];
        const memberId = member._id;
        return memberId;
    } else {
        // Handle case where no member is found with that email
        return null;
    }
}
export const createManualAdoptionRequest = webMethod(
    Permissions.Admin,
    async (formData) => {
        try {
            // Validate puppy exists and is available
            const puppy = await wixData.get('Properties', formData.puppyId);
            if (!puppy) {
                throw new Error('Puppy not found with the provided ID');
            }

            if (puppy.availability !== 'Available') {
                throw new Error('Puppy is no longer available for adoption');
            }
            let memberId = await getMemberIdByEmail(formData.email);
            // Create adoption request
            const adoptionRequest = {
                memberId: memberId, // Guest user
                puppyId: formData.puppyId,
                puppyName: puppy.title,
                breed: puppy.breed,
                price: puppy.price.toString(), // Store as string with $ symbol for display
                pic: puppy.image || '', // Use existing puppy image if available
                chipNumber: puppy.chipNumber, // Add chip number from Properties collection
                // Additional Properties fields
                description: puppy.description || '',
                meetDad: puppy.meetDad || '',
                energy: puppy.energy || '',
                dateOfBirth: puppy.dateOfBirth || '',
                color: puppy.color || '',
                gallery: puppy.gallery || [],
                meetMom: puppy.meetMom || '',
                gender: puppy.gender || '',
                availability: 'Reserved',
                status: 'ready_for_pickup', // New payment status
                docStatus: 'evaluation', // Document status
                depositPaid: true,
                depositTx: 'offline', // Special transaction ID for offline deposits
                depositAmount: formData.depositAmount,
                // User info from form
                firstName: formData.firstName,
                lastName: formData.lastName,
                email: formData.email,
                phone: formData.phone,
                address: formData.address,
                // Tracking fields
                lastUpdated: new Date(),
                // Guest user indicator
                isGuestUser: true,

                // Offline deposit specific fields
                offlineDeposit: true,
                offlineDepositDate: new Date(formData.depositDate)
            };

            const { _id: requestId } = await wixData.insert('AdoptionRequests', adoptionRequest);

            // Create transaction record for offline deposit
            const transaction = {
                amount: formData.depositAmount,
                transactionDate: new Date(formData.depositDate),
                transactionId: 'offline',
                adoptionRequestReference: requestId,
                userId: memberId, // Guest user
                paymentType: 'Deposit',
                notes: `Offline deposit - ${formData.notes || 'No additional notes'}`
            };
            await wixData.insert('Transactions', transaction);

            // Update puppy availability to Reserved
            const updatedPuppy = {
                ...puppy,
                availability: 'Reserved',
                _updatedDate: new Date()
            };
            await wixData.update('Properties', updatedPuppy);

            // Check if it's a litter or puppy
            const isLitter = puppy.title && puppy.title.toLowerCase().includes('litter');
            console.log(`Manual deposit for ${isLitter ? 'Litter' : 'Puppy'}: ${puppy.title}`);

            // Send confirmation emails
            try {
                // Send client email
                if (formData.email) {
                    let clientContactId;

                    // Guest user - create or find contact using email
                    try {
                        const contactInfo = {
                            name: {
                                first: formData.firstName || 'Guest',
                                last: formData.lastName || 'User'
                            },
                            emails: [
                                { email: formData.email }
                            ],
                            phones: formData.phone ? [
                                { phone: formData.phone }
                            ] : []
                        };

                        const resolvedContact = await contacts.appendOrCreateContact(contactInfo);
                        clientContactId = resolvedContact.contactId;
                    } catch (contactError) {
                        console.error('Error creating/finding contact:', contactError);
                        // Skip email if contact creation fails
                        clientContactId = null;
                    }

                    if (clientContactId) {
                        // Convert image URL to download URL
                        let imageDownloadUrl = '';
                        if (puppy.image) {
                            try {
                                imageDownloadUrl = await mediaManager.getDownloadUrl(puppy.image);
                                console.log('Image download URL generated:', imageDownloadUrl);
                            } catch (imageError) {
                                console.error(`Error getting download URL for ${puppy.image}:`, imageError);
                                imageDownloadUrl = puppy.image; // Fallback to original URL
                            }
                        }
                        
                        // Prepare email variables - different for litter vs puppy
                        let emailOptions;
                        
                        if (isLitter) {
                            // Litter template: PuppyName, SIT1_URL, FirstName (NO PickupDate)
                            emailOptions = {
                                variables: {
                                    FirstName: formData.firstName || 'Valued Customer',
                                    PuppyName: puppy.title,
                                    SIT1_URL: imageDownloadUrl
                                }
                            };
                        } else {
                            // Puppy template: PuppyName, SIT1_URL, FirstName, PickupDate
                            let pickupDateValue = '';
                            if (puppy.pickupDate) {
                                pickupDateValue = puppy.pickupDate;
                            } else {
                                // Calculate default pickup date (1 day from now)
                                const pickupDate = new Date();
                                pickupDate.setDate(pickupDate.getDate() + 1); // 1 day
                                pickupDateValue = pickupDate.toLocaleDateString('en-US', {
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric'
                                });
                            }
                            
                            emailOptions = {
                                variables: {
                                    FirstName: formData.firstName || 'Valued Customer',
                                    PuppyName: puppy.title,
                                    SIT1_URL: imageDownloadUrl,
                                    PickupDate: pickupDateValue
                                }
                            };
                        }
                        
                        // Use different email template based on whether it's a litter or puppy
                        const emailTemplateId = isLitter ? 'V2S3FTx' : 'V2S2hnh';
                        
                        console.log(`Sending ${isLitter ? 'litter' : 'puppy'} manual deposit confirmation email to ${formData.email}`);
                        await triggeredEmails.emailContact(emailTemplateId, clientContactId, emailOptions);
                    }
                }

                // Admin notification email
                const adminSubject = `New Manual Adoption Request - ${puppy.title} Reserved by ${`${formData.firstName || ''} ${formData.lastName || ''}`.trim() || 'Guest User'}`;
                const adminBody = `
New Manual Adoption Request Created

Customer Information:
• Name: ${`${formData.firstName || ''} ${formData.lastName || ''}`.trim() || 'Guest User'}
• Email: ${formData.email || 'No email provided'}
• Phone: ${formData.phone || 'No phone provided'}
• Address: ${formData.address || 'No address provided'}

Puppy Details:
• Name: ${puppy.title}
• Breed: ${puppy.breed}
• Chip Number: ${puppy.chipNumber || 'Not Available'}
• Deposit Amount: $${formData.depositAmount}
• Deposit Date: ${new Date(formData.depositDate).toLocaleDateString()}
• Request ID: ${requestId}

Additional Notes:
${formData.notes || 'No additional notes'}

Action Required:
1. Review the adoption request in the admin panel
2. Contact the customer to schedule next steps
3. Update the request status as needed

Please log into your admin dashboard to process this request.

---
This is an automated notification from the Golden Puppies system.
                `;

                // Send admin email
                await sendTriggeredEmail('UvwTxe0', 'c8537383-a0c8-4753-add7-6809fb452989', adminSubject, adminBody);

            } catch (emailError) {
                console.error('Error sending confirmation emails:', emailError);
                // Don't throw error here - manual request was successful, email failure shouldn't break the process
            }

            return {
                success: true,
                requestId: requestId,
                message: 'Manual adoption request created successfully'
            };

        } catch (error) {
            console.error('Error creating manual adoption request:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }
);
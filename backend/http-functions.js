/*******************
 http-functions.js
********************

HTTP Functions for Golden Puppies Adoption Platform
Handles DottedSign webhook events for document signing status updates.

*********
 Webhook Endpoints
*********

POST /_functions/webhook - Receives webhook events from DottedSign
GET  /_functions/webhook - Test endpoint to verify webhook is active

***/

import { ok, badRequest, serverError } from 'wix-http-functions';
import wixData from 'wix-data';
import wixSecretsBackend from 'wix-secrets-backend';
import crypto from 'crypto';

// GET function (this one works)
export function get_webhook(request) {
    const response = {
        "headers": {
            "Content-Type": "application/json"
        },
        "body": {
            "message": "Webhook endpoint is active",
            "timestamp": new Date().toISOString(),
            "method": "GET",
            "status": "ready"
        }
    };

    return ok(response);
}

export function post_webhook(request) {
    let options = {
        headers: {
            "Content-Type": "application/json",
        },
    };

    // Get the webhook data from the request body
    return request.body
        .text()
        .then((body) => {
            console.log('=== POST WEBHOOK DEBUG ===');
            console.log('Raw body text:', body);

            // Parse the JSON body
            const webhookData = JSON.parse(body);
            console.log('Parsed webhook data:', webhookData);

            // Extract DottedSign webhook fields
            const {
                resource_id, // Task ID
                resource_type, // Should be 'task'
                action_name, // Event type (signed, completed, etc.)
                event_datetime, // When event occurred
                event_email, // Email of person who triggered event
                ip_address, // IP address
                user_agent // User agent
            } = webhookData;

            console.log('Processing DottedSign webhook:');
            console.log('- Resource ID (Task ID):', resource_id);
            console.log('- Resource Type:', resource_type);
            console.log('- Action Name:', action_name);
            console.log('- Event Email:', event_email);
            console.log('- Event DateTime:', event_datetime);

            // Handle different webhook events based on DottedSign action_name
            switch (action_name) {
            case 'signed':
                console.log('Processing signed event');
                return handleSignerSigned(resource_id, event_email, event_datetime);

            case 'completed':
                console.log('Processing completed event');

                return handleTaskCompleted(resource_id, event_datetime);

            case 'declined':
                console.log('Processing declined event');
                return Promise.resolve({ message: 'handleTaskDeclined' });
                return handleTaskDeclined(resource_id, event_email, event_datetime);

            case 'voided':
                console.log('Processing voided event');
                return Promise.resolve({ message: 'handleTaskVoided' });
                return handleTaskVoided(resource_id, event_datetime);

            case 'sent':
                console.log('Processing sent event');
                return Promise.resolve({ message: 'handleTaskSent' });
                return handleTaskSent(resource_id, event_datetime);

            default:
                console.log('Processing unknown event:', action_name);
                return Promise.resolve({ message: 'Unknown event processed' });
            }
        })
        .then((result) => {
            options.body = {
                success: true,
                message: "Webhook processed successfully",
                result: result,
                timestamp: new Date().toISOString()
            };
            return ok(options);
        })
        .catch((error) => {
            console.error('Error processing webhook:', error);
            options.body = {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
            return serverError(options);
        });
}

// Helper functions for different webhook events
async function handleSignerSigned(taskId, signerEmail, signedAt) {
    try {
        console.log('Handling signer signed:', { taskId, signerEmail, signedAt });

        // Find the adoption request by task ID
        const adoptionRequests = await wixData.query('AdoptionRequests')
            .eq('taskId', taskId)
            .find({ suppressAuth: true });

        if (adoptionRequests.items.length > 0) {
            const request = adoptionRequests.items[0];
            console.log('Found adoption request:', request._id);

            // Check if admin signed (seller email)
            if (signerEmail === 'victormcshan@gmail.com') {
                console.log('Admin signed, updating docStatus...');

                // Admin signed - update docStatus to waiting for signature and mark contract as Admin Signed
                await wixData.update('AdoptionRequests', {
                    ...request,
                    docStatus: 'waiting_for_signature',
                    adminSignedAt: new Date(signedAt),
                    availability: 'Reserved',
                    contractStatus: 'Admin Signed',
                    adminSignLink: request.signLink,
                    signLink: '',
                    shareLinkExpiresAt: '',
                    lastUpdated: new Date()
                }, { suppressAuth: true });

                console.log('DocStatus updated to waiting_for_signature, contractStatus: Admin Signed');

            } else {
                console.log('Buyer signed:', signerEmail);

                // Buyer signed - update docStatus to waiting for contract approval
                await wixData.update('AdoptionRequests', {
                    ...request,
                    docStatus: 'waiting_contract_approval',
                    contractStatus: 'Completed',
                    completedAt: new Date(signedAt),
                    lastUpdated: new Date()
                }, { suppressAuth: true });

                console.log('DocStatus updated to waiting_contract_approval');
            }
        } else {
            console.log('No adoption request found for taskId:', taskId);
        }
    } catch (error) {
        console.error('Error handling signer signed:', error);
    }
}

async function handleTaskCompleted(taskId, completedAt) {
    try {
        console.log('Handling task completed:', { taskId, completedAt });

        const adoptionRequests = await wixData.query('AdoptionRequests')
            .eq('taskId', taskId)
            .find({ suppressAuth: true });

        if (adoptionRequests.items.length > 0) {
            const request = adoptionRequests.items[0];

            // Update docStatus to contract signed when task is completed
            await wixData.update('AdoptionRequests', {
                ...request,
                docStatus: 'contract_signed',
                contractStatus: 'Completed',
                completedAt: new Date(completedAt),
                lastUpdated: new Date()
            }, { suppressAuth: true });

            console.log('DocStatus updated to contract_signed');
        } else {
            console.log('No adoption request found for taskId:', taskId);
        }
    } catch (error) {
        console.error('Error handling task completed:', error);
    }
}

async function handleTaskDeclined(taskId, declinedBy, declinedAt) {
    try {
        console.log('Handling task declined:', { taskId, declinedBy, declinedAt });

        const adoptionRequests = await wixData.query('AdoptionRequests')
            .eq('taskId', taskId)
            .find({ suppressAuth: true });

        if (adoptionRequests.items.length > 0) {
            const request = adoptionRequests.items[0];

            // Reset docStatus to evaluation when contract is declined
            await wixData.update('AdoptionRequests', {
                ...request,
                docStatus: 'evaluation',
                contractStatus: 'Declined',
                declinedAt: new Date(declinedAt),
                declinedBy: declinedBy,
                lastUpdated: new Date()
            }, { suppressAuth: true });

            console.log('Adoption request marked as declined, docStatus reset to evaluation:', request._id);
        }
    } catch (error) {
        console.error('Error handling task declined:', error);
    }
}

async function handleTaskVoided(taskId, voidedAt) {
    try {
        console.log('Handling task voided:', { taskId, voidedAt });

        const adoptionRequests = await wixData.query('AdoptionRequests')
            .eq('taskId', taskId)
            .find({ suppressAuth: true });

        if (adoptionRequests.items.length > 0) {
            const request = adoptionRequests.items[0];

            // Reset docStatus to evaluation when contract is voided
            await wixData.update('AdoptionRequests', {
                ...request,
                docStatus: 'evaluation',
                contractStatus: 'Voided',
                voidedAt: new Date(voidedAt),
                lastUpdated: new Date()
            }, { suppressAuth: true });

            console.log('Adoption request marked as voided:', request._id);
        }
    } catch (error) {
        console.error('Error handling task voided:', error);
    }
}

async function handleTaskSent(taskId, sentAt) {
    try {
        console.log('Handling task sent:', { taskId, sentAt });

        const adoptionRequests = await wixData.query('AdoptionRequests')
            .eq('taskId', taskId)
            .find({ suppressAuth: true });

        if (adoptionRequests.items.length > 0) {
            const request = adoptionRequests.items[0];

            // Update docStatus to waiting for signature when contract is sent
            await wixData.update('AdoptionRequests', {
                ...request,
                docStatus: 'waiting_for_signature',
                contractStatus: 'Sent',
                sentAt: new Date(sentAt),
                lastUpdated: new Date()
            }, { suppressAuth: true });

            console.log('Adoption request marked as sent:', request._id);
        }
    } catch (error) {
        console.error('Error handling task sent:', error);
    }
}
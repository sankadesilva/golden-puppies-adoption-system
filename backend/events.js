// Backend/events.js
import wixData from 'wix-data';

// Event handler for when a member is created (user registers)
export function wixMembers_onMemberCreated(event) {
    const memberNickname = event.entity.profile.nickname;
    const creationEventId = event.metadata.id;
    
    console.log('New member created:', {
        nickname: memberNickname,
        eventId: creationEventId,
        event: event
    });
    
    // Extract member ID and email from the event using correct paths
    const memberId = event.entity._id; // Member ID is in entity._id
    const email = event.entity.loginEmail; // Email is in entity.loginEmail
    
    console.log('Extracted member info:', {
        memberId: memberId,
        email: email
    });
    
    // Check if this new member has any guest adoption requests to link
    if (email) {
        linkGuestAdoptionRequests(memberId, email);
    } else {
        console.log('No email found for new member, cannot link adoption requests');
    }
}

// Function to link guest adoption requests to a member
async function linkGuestAdoptionRequests(memberId, email) {
    try {
        console.log(`Checking for guest adoption requests for email: ${email}`);

        // Find all adoption requests with this email
        const allRequests = await wixData.query('AdoptionRequests')
            .eq('email', email)
            .find();

        if (allRequests.items.length === 0) {
            console.log('No adoption requests found for this email');
            return;
        }

        // Filter for guest requests (no memberId or empty memberId)
        const guestRequests = allRequests.items.filter(request => 
            !request.memberId || 
            request.memberId === '' || 
            request.memberId === null
        );

        if (guestRequests.length === 0) {
            console.log('No guest adoption requests found for this email');
            return;
        }

        console.log(`Found ${guestRequests.length} guest adoption requests to link`);

        // Update each guest request with the member ID
        for (const request of guestRequests) {
            try {
                // Get current request data to preserve all information
                const currentRequest = await wixData.get('AdoptionRequests', request._id);
                
                // Update only the necessary fields
                const updatedRequest = {
                    ...currentRequest, // Preserve all existing data
                    memberId: memberId, // Link to current member
                    isGuestUser: false, // Mark as member user
                    lastUpdated: new Date() // Update timestamp
                };

                // Update the adoption request
                await wixData.update('AdoptionRequests', updatedRequest);
                
                console.log(`Linked adoption request ${request._id} to member ${memberId}`);
                
            } catch (updateError) {
                console.error(`Error updating adoption request ${request._id}:`, updateError);
            }
        }

        console.log('Finished linking guest adoption requests');

    } catch (error) {
        console.error('Error in linkGuestAdoptionRequests:', error);
    }
}

// Event handler for when an invoice is created
export function wixBilling_onInvoiceCreated(event) {
    const invoiceTitle = event.title;
    const invoiceId = event.id.id;
    
    console.log('Invoice created:', {
        invoiceId: invoiceId,
        title: invoiceTitle,
        event: event
    });
    
    // Extract chip number from invoice title (format: "chipNumber title")
    const titleParts = invoiceTitle.split(' ');
    const chipNumber = titleParts[0];
    const puppyTitle = titleParts.slice(1).join(' ');
    
    console.log('Extracted from invoice title:', {
        chipNumber: chipNumber,
        puppyTitle: puppyTitle
    });
    
    // Find adoption request by chip number
    findAndUpdateAdoptionRequestByChipNumber(chipNumber, {
        finalInvoiceId: invoiceId,
        finalInvoiceTitle: invoiceTitle,
        finalInvoiceStatus: 'created',
        finalInvoiceCreatedAt: new Date()
    });
}

// Event handler for when an invoice is paid
export function wixBilling_onInvoicePaid(event) {
    const invoiceId = event.id.id;
    const email = event.customer.email;
    
    console.log('Invoice paid:', {
        invoiceId: invoiceId,
        customerEmail: email,
        event: event
    });
    
    // Find adoption request by invoice ID and update status
    findAndUpdateAdoptionRequestByInvoiceId(invoiceId, {
        finalInvoiceStatus: 'paid',
        finalInvoicePaidAt: new Date(),
        status: 'full_payment_done', // Update payment status
        lastUpdated: new Date()
    });
}

// Function to find and update adoption request by chip number
async function findAndUpdateAdoptionRequestByChipNumber(chipNumber, updateData) {
    try {
        console.log(`Looking for adoption request with chip number: ${chipNumber}`);
        
        // Find adoption request by chip number
        const requests = await wixData.query('AdoptionRequests')
            .eq('chipNumber', Number(chipNumber))
            .find();
        
        if (requests.items.length === 0) {
            console.log('No adoption request found with this chip number');
            return;
        }
        
        if (requests.items.length > 1) {
            console.warn(`Multiple adoption requests found with chip number ${chipNumber}, updating the first one`);
        }
        
        const request = requests.items[0];
        console.log(`Found adoption request: ${request._id}`);
        
        // Get current request data to preserve all information
        const currentRequest = await wixData.get('AdoptionRequests', request._id);
        
        // Update with new data
        const updatedRequest = {
            ...currentRequest,
            ...updateData
        };
        
        // Update the adoption request
        await wixData.update('AdoptionRequests', updatedRequest);
        
        console.log(`Updated adoption request ${request._id} with invoice data`);
        
    } catch (error) {
        console.error('Error in findAndUpdateAdoptionRequestByChipNumber:', error);
    }
}

// Function to find and update adoption request by invoice ID
async function findAndUpdateAdoptionRequestByInvoiceId(invoiceId, updateData) {
    try {
        console.log(`Looking for adoption request with invoice ID: ${invoiceId}`);
        
        // Find adoption request by invoice ID
        const requests = await wixData.query('AdoptionRequests')
            .eq('finalInvoiceId', invoiceId)
            .find();
        
        if (requests.items.length === 0) {
            console.log('No adoption request found with this invoice ID');
            return;
        }
        
        if (requests.items.length > 1) {
            console.warn(`Multiple adoption requests found with invoice ID ${invoiceId}, updating the first one`);
        }
        
        const request = requests.items[0];
        console.log(`Found adoption request: ${request._id}`);
        
        // Get current request data to preserve all information
        const currentRequest = await wixData.get('AdoptionRequests', request._id);
        
        // Update with new data
        const updatedRequest = {
            ...currentRequest,
            ...updateData
        };
        
        // Update the adoption request
        await wixData.update('AdoptionRequests', updatedRequest);
        
        console.log(`Updated adoption request ${request._id} with payment completion`);
        
    } catch (error) {
        console.error('Error in findAndUpdateAdoptionRequestByInvoiceId:', error);
    }
}
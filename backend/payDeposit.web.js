import { Permissions, webMethod } from 'wix-web-module';
import wixPayBackend from 'wix-pay-backend';
import wixData from 'wix-data';
import { triggeredEmails, contacts } from 'wix-crm-backend';
import { mediaManager } from 'wix-media-backend';

//import { contacts, labels } from 'wix-crm-backend';

// Email function for sending triggered emails
export async function sendTriggeredEmail(emailId, contactId, subject, body) {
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

export const createDepositPayment = webMethod(Permissions.Anyone, async (amount, breed) => {
    try {
        let name = breed + " Puppy Deposit"
        return wixPayBackend.createPayment({
            items: [{
                name: name,
                price: amount,
                quantity: 1
            }],
            amount: amount
        });
    } catch (error) {
        console.error('Error creating deposit payment:', error);
        throw new Error('Failed to create payment');
    }
});

export const createFinalPayment = webMethod(Permissions.Anyone, async (amount, puppyId) => {
    try {
        // Get puppy details for payment description
        const puppy = await wixData.get('Properties', puppyId);
        const puppyName = puppy?.title || 'Puppy';

        return wixPayBackend.createPayment({
            items: [{
                name: `Final Payment - ${puppyName}`,
                price: amount,
                quantity: 1
            }],
            amount: amount
        });
    } catch (error) {
        console.error('Error creating final payment:', error);
        throw new Error('Failed to create final payment');
    }
});

export const processDeposit = webMethod(Permissions.Anyone, async (puppyId, userId, transactionId, amount, userInfo, depositNote, address) => {
    if (!puppyId || !transactionId) {
        throw new Error('Missing required parameters: puppyId and transactionId are required.');
    }

    try {
        // 1. Fetch puppy and validate availability
        const puppy = await wixData.get('Properties', puppyId)
            .catch(() => { throw new Error('Puppy not found.'); });

        if (puppy.availability !== 'Available') {
            throw new Error('Puppy is no longer available.');
        }

        // 2. Update puppy status
        const updatedPuppy = {
            ...puppy,
            availability: 'Reserved',
            _updatedDate: new Date()
        };
        await wixData.update('Properties', updatedPuppy);

        // 3. Create adoption request with all required fields
        const request = {
            memberId: userId || null, // Handle null userId for guest users
            puppyId: puppyId,
            puppyName: puppy.title, // Use 'title' instead of 'name'
            breed: puppy.breed,
            price: puppy.price, // Store as string with $ symbol for display purposes
            pic: puppy.image, // Use 'image' field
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
            depositTx: transactionId,
            depositAmount: amount,
            // Add user info fields from payment (required for guest users)
            firstName: userInfo?.firstName || '',
            lastName: userInfo?.lastName || '',
            email: userInfo?.email || '',
            phone: userInfo?.phone || '',
            // Add tracking fields
            lastUpdated: new Date(),
            // Add guest user indicator
            isGuestUser: !userId,
            depositNote: depositNote,
            address: address
        };

        const { _id: requestId } = await wixData.insert('AdoptionRequests', request);

        // 4. Create transaction record
        const transaction = {
            amount: amount,
            transactionDate: new Date(),
            transactionId: transactionId,
            adoptionRequestReference: requestId,
            userId: userId || null, // Store userId if available, null for guests
            paymentType: 'deposit'
        };
        await wixData.insert('Transactions', transaction);

        // 5. Check if it's a litter or puppy
        const isLitter = puppy.title && puppy.title.toLowerCase().includes('litter');
        console.log(`Deposit for ${isLitter ? 'Litter' : 'Puppy'}: ${puppy.title}`);

        // 6. Send confirmation emails
        try {
            // Send client email
            if (userInfo?.email) {
                let clientContactId;

                if (userId) {
                    // User is logged in, use their userId as contactId
                    clientContactId = userId;
                } else {
                    // Guest user - create or find contact using email
                    try {
                        const contactInfo = {
                            name: {
                                first: userInfo?.firstName || 'Guest',
                                last: userInfo?.lastName || 'User'
                            },
                            emails: [
                                { email: userInfo.email }
                            ],
                            phones: userInfo?.phone ? [
                                { phone: userInfo.phone }
                            ] : []
                        };

                        const resolvedContact = await contacts.appendOrCreateContact(contactInfo);
                        clientContactId = resolvedContact.contactId;
                    } catch (contactError) {
                        console.error('Error creating/finding contact:', contactError);
                        // Skip email if contact creation fails
                        clientContactId = null;
                    }
                }

                if (clientContactId) {
                    try {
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
                                    FirstName: userInfo?.firstName || 'Valued Customer',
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
                                    FirstName: userInfo?.firstName || 'Valued Customer',
                                    PuppyName: puppy.title,
                                    SIT1_URL: imageDownloadUrl,
                                    PickupDate: pickupDateValue
                                }
                            };
                        }
                        
                        // Use different email template based on whether it's a litter or puppy
                        const emailTemplateId = isLitter ? 'V2S3FTx' : 'V2S2hnh';
                        
                        console.log(`Sending ${isLitter ? 'litter' : 'puppy'} deposit confirmation email to ${userInfo.email}`);
                        await triggeredEmails.emailContact(emailTemplateId, clientContactId, emailOptions);
                        console.log('Email sent successfully');
                    } catch (error) {
                        console.error('Error sending email:', error);
                    }
                }
            }

            // Admin notification email
            const adminSubject = `New Deposit Payment - ${puppy.title} Reserved by ${`${userInfo?.firstName || ''} ${userInfo?.lastName || ''}`.trim() || 'Guest User'}`;
            const adminBody = `
New Deposit Payment Received

Customer Information:
• Name: ${`${userInfo?.firstName || ''} ${userInfo?.lastName || ''}`.trim() || 'Guest User'}
• Email: ${userInfo?.email || 'No email provided'}
• Phone: ${userInfo?.phone || 'No phone provided'}

Puppy Details:
• Name: ${puppy.title}
• Breed: ${puppy.breed}
• Deposit Amount: $${amount}
• Transaction ID: ${transactionId}
• Request ID: ${requestId}

Additional Notes:
${depositNote || 'No additional notes'}

Action Required:
1. Review the adoption request in the admin panel
2. Contact the customer to schedule next steps
3. Update the request status as needed

Please log into your admin dashboard to process this request.

---
This is an automated notification from the Golden Puppies system.
      `;

            // Send admin email (you'll need to replace 'ADMIN_EMAIL_ID' with actual email ID)
            // For admin email, you'll need to use your admin contact ID
            await sendTriggeredEmail('UvwTxe0', 'c8537383-a0c8-4753-add7-6809fb452989', adminSubject, adminBody);

        } catch (emailError) {
            console.error('Error sending confirmation emails:', emailError);
            // Don't throw error here - deposit was successful, email failure shouldn't break the process
        }

        // 6. Return request ID
        return { requestId };

    } catch (error) {
        console.error('Error processing deposit:', error);
        throw new Error('Failed to process deposit: ' + error.message);
    }
});

export const processFinalPayment = webMethod(Permissions.Anyone, async (puppyId, userId, transactionId, amount, userInfo, requestId) => {
    if (!puppyId || !transactionId || !requestId) {
        throw new Error('Missing required parameters: puppyId, transactionId, and requestId are required.');
    }

    try {
        // 1. Get the adoption request
        const adoptionRequest = await wixData.get('AdoptionRequests', requestId);
        if (!adoptionRequest) {
            throw new Error('Adoption request not found.');
        }

        // 2. Validate the request status
        if (adoptionRequest.status !== 'waiting_for_final_payment') {
            throw new Error('Adoption request is not in the correct status for final payment.');
        }

        // 3. Create final payment transaction record
        const transaction = {
            amount: amount,
            transactionDate: new Date(),
            transactionId: transactionId,
            adoptionRequestReference: requestId,
            userId: userId || null, // Store userId if available, null for guests
            paymentType: 'final_payment'
        };
        await wixData.insert('Transactions', transaction);

        // 4. Update adoption request status
        const updatedRequest = {
            ...adoptionRequest,
            status: 'full_payment_done',
            finalPaymentTx: transactionId,
            finalPaymentAmount: amount,
            lastUpdated: new Date()
        };
        await wixData.update('AdoptionRequests', updatedRequest);

        // 5. Update puppy availability to Adopted
        const puppy = await wixData.get('Properties', puppyId);
        if (puppy) {
            const updatedPuppy = {
                ...puppy,
                availability: 'Adopted',
                _updatedDate: new Date()
            };
            await wixData.update('Properties', updatedPuppy);
        }

        // 6. Return success
        return {
            success: true,
            message: 'Final payment processed successfully'
        };

    } catch (error) {
        console.error('Error processing final payment:', error);
        throw new Error('Failed to process final payment: ' + error.message);
    }
});
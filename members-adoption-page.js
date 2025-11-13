import wixUsers from 'wix-users';
import wixData from 'wix-data';
import wixPayFrontend from 'wix-pay-frontend';
import wixWindowFrontend from 'wix-window-frontend';
import { generateSigningLink, checkTaskStatus } from 'backend/dottedsign.web.js';
import { createFinalPayment, processFinalPayment } from 'backend/payDeposit.web.js';
import { getInvoicePreviewUrlByTitle } from 'backend/invoices.web.js';
import { uploadVaccinationRecord, getVaccinationRecords } from 'backend/vaccinationRecords.web.js';
import { currentMember } from 'wix-members-frontend';

// ...

// Sample options value:
// {
//   fieldsets: [ 'FULL' ]
// }

const CHECKLIST_ITEMS = [{
        _id: "0",
        text: "Choose a name for your new Goldendoodle or Golden Retriever puppy.",
        type: 'checkbox',
        badgeField: 'badge0'
    },
    {
        _id: "1",
        text: "Register Your Puppy's Microchip",
        type: 'checkbox',
        badgeField: 'badge1'
    },
    {
        _id: "2",
        text: "Find a Vet & Schedule Your Puppy's First Visit",
        type: 'date',
        badgeField: 'badge2',
        dateField: 'vetVisitDate'
    },
    {
        _id: "3",
        text: "Order Puppy Food (We Recommend TLC - PLUS you get a discount + Free Shipping!)",
        type: 'checkbox',
        badgeField: 'badge3'
    },
    {
        _id: "4",
        text: "Order NuVet Plus Puppy Vitamins (Use our Discount Code 79883)",
        type: 'checkbox',
        badgeField: 'badge4'
    },
    {
        _id: "5",
        text: "Register your Golden Retriever with the AKC or Goldendoodle with the CKC. Once registration is completed, upload your Registration Certificate to earn a badge",
        type: 'upload',
        badgeField: 'badge5',
        uploadField: 'registrationCertificate'
    },
    {
        _id: "6",
        text: "Sign Up for Online Puppy Training School",
        type: 'checkbox',
        badgeField: 'badge6'
    },
    {
        _id: "7",
        text: "Sign Up for Pet Insurance with Trupanion & Get Free 30 Days insurance coverage with our code: BR1PL9220",
        type: 'checkbox',
        badgeField: 'badge7'
    }
];

// Store current request ID for checklist operations
let currentChecklistRequestId = null;
// Function to link guest adoption requests (runs in browser)
async function linkGuestAdoptionRequestsFrontend(memberId, email) {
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
        console.error('Error in linkGuestAdoptionRequestsFrontend:', error);
    }
}
/**
 * Initialize the puppy checklist in reservedState
 * @param {Object} req - The adoption request object
 * @param {String} requestId - The adoption request ID
 */
async function initializePuppyChecklist(req, requestId) {
    try {
        currentChecklistRequestId = requestId;

        // Check if checklist repeater exists
        let checklistRepeater;
        try {
            checklistRepeater = $w('#checklistRepeater');
        } catch (e) {
            console.warn('Checklist repeater not found:', e.message);
            return;
        }

        if (!checklistRepeater) {
            return;
        }

        // Load checklist data from the request
        const checklistData = CHECKLIST_ITEMS.map(item => {
            const isCompleted = req[item.badgeField] === true;
            const dateValue = item.dateField ? req[item.dateField] : null;
            const uploadValue = item.uploadField ? req[item.uploadField] : null;

            return {
                ...item,
                completed: isCompleted,
                dateValue: dateValue,
                uploadValue: uploadValue
            };
        });
        console.log(checklistData);
        // Set up repeater data
        checklistRepeater.data = await checklistData;

    } catch (error) {
        console.error('Error initializing puppy checklist:', error);
    }
}

/**
 * Set up checklist repeater item handlers
 */
$w('#checklistRepeater').onItemReady(($item, itemData) => {
    const itemId = itemData._id;

    // Get elements from repeater item
    let checklistText, checklistCheckbox, checklistBadge, checklistDate, checklistUpload;

    try {
        checklistText = $item('#checklistText');
        checklistCheckbox = $item('#checklistCheckbox');
        checklistBadge = $item('#checklistBadge');
        checklistDate = $item('#checklistDate');
        checklistUpload = $item('#checklistUpload');
    } catch (e) {
        console.warn('Checklist item elements not found:', e.message);
        return;
    }

    // Set text
    if (checklistText) {
        checklistText.text = itemData.text;
    }

    // Show/hide elements based on completion status
    if (itemData.completed) {
        // Show badge, hide checkbox and other input elements
        if (checklistBadge) checklistBadge.show();
        if (checklistCheckbox) checklistCheckbox.hide();
        if (checklistDate) checklistDate.hide();
        if (checklistUpload) checklistUpload.hide();

    } else {
        // Hide badge, show appropriate input element
        if (checklistBadge) checklistBadge.hide();

        if (itemData.type === 'checkbox') {
            if (checklistCheckbox) {
                checklistCheckbox.show();
                checklistCheckbox.checked = false;
                checklistCheckbox.onChange(async () => {
                    if (checklistCheckbox.checked) {
                        // Immediately update UI - hide checkbox, show badge
                        if (checklistCheckbox) checklistCheckbox.hide();
                        if (checklistBadge) checklistBadge.show();
                        // Update database
                        await updateChecklistBadge(itemId, true);
                    }
                });
            }
            if (checklistDate) checklistDate.hide();
            if (checklistUpload) checklistUpload.hide();

        } else if (itemData.type === 'date') {
            if (checklistDate) {
                checklistDate.show();
                if (itemData.dateValue) {
                    checklistDate.value = new Date(itemData.dateValue);
                } else {
                    checklistDate.value = null;
                }
                checklistDate.onChange(async () => {
                    if (checklistDate.value) {
                        // Immediately update UI - hide date picker, show badge
                        if (checklistDate) checklistDate.hide();
                        if (checklistBadge) checklistBadge.show();
                        // Update database
                        const item = CHECKLIST_ITEMS.find(i => i._id === itemId);
                        await updateChecklistBadge(itemId, true, { dateField: item?.dateField, dateValue: checklistDate.value });
                    }
                });
            }
            if (checklistCheckbox) checklistCheckbox.hide();
            if (checklistUpload) checklistUpload.hide();

        } else if (itemData.type === 'upload') {
            if (checklistUpload) {
                checklistUpload.show();
                // Set up file upload handler
                checklistUpload.onChange(async () => {
                    if (checklistUpload.value && checklistUpload.value.length > 0) {
                        await handleRegistrationUpload(itemId, checklistUpload, checklistBadge);
                    }
                });
            }
            if (checklistCheckbox) checklistCheckbox.hide();
            if (checklistDate) checklistDate.hide();

        }
    }
});

/**
 * Update checklist badge in database
 * @param {String} itemId - ID of the checklist item
 * @param {Boolean} completed - Whether the item is completed
 * @param {Object} additionalData - Additional data to update (e.g., date, file URL)
 */
async function updateChecklistBadge(itemId, completed, additionalData = {}) {
    try {
        if (!currentChecklistRequestId) {
            console.error('No current request ID for checklist update');
            return;
        }

        const item = CHECKLIST_ITEMS.find(i => i._id === itemId);
        if (!item) {
            console.error('Invalid checklist item ID:', itemId);
            return;
        }

        // Get existing request to preserve all fields
        const existingRequest = await wixData.get('AdoptionRequests', currentChecklistRequestId);
        if (!existingRequest) {
            throw new Error('Adoption request not found');
        }

        // Prepare update data
        const updateData = {
            ...existingRequest,
            [item.badgeField]: completed,
            _updatedDate: new Date()
        };

        // Add additional data if provided (e.g., date, file URL)
        if (additionalData.dateField && additionalData.dateValue) {
            updateData[additionalData.dateField] = additionalData.dateValue;
        }

        if (additionalData.uploadField && additionalData.uploadValue) {
            updateData[additionalData.uploadField] = additionalData.uploadValue;
        }

        // Update the request
        await wixData.update('AdoptionRequests', updateData);

        // Note: UI is already updated immediately in the onChange handlers
        // We don't need to refresh the entire checklist since we update UI first
        console.log(`Badge ${itemId} updated successfully`);

    } catch (error) {
        console.error('Error updating checklist badge:', error);
        showError('Failed to update checklist item. Please try again.');
    }
}

/**
 * Handle registration certificate upload
 * @param {String} itemId - ID of the checklist item
 * @param {Object} uploadElement - The file upload element
 * @param {Object} badgeElement - The badge element to show after upload
 */
async function handleRegistrationUpload(itemId, uploadElement, badgeElement) {
    try {
        if (!uploadElement || !uploadElement.value || uploadElement.value.length === 0) {
            showError('Please select a file to upload');
            return;
        }

        // Disable upload element during upload
        if (uploadElement) {
            uploadElement.disable();
        }

        // Upload the file
        const uploadedFiles = await uploadElement.uploadFiles();

        if (!uploadedFiles || uploadedFiles.length === 0) {
            if (uploadElement) uploadElement.enable();
            showError('Upload failed. Please try again.');
            return;
        }

        // Get the file URL (file upload returns array with fileUrl property)
        const fileUrl = uploadedFiles[0]?.fileUrl;

        if (!fileUrl) {
            if (uploadElement) uploadElement.enable();
            showError('Upload failed. Please try again.');
            return;
        }

        // Immediately update UI - hide upload element, show badge
        if (uploadElement) uploadElement.hide();
        if (badgeElement) badgeElement.show();

        // Update the badge with the file URL
        const item = CHECKLIST_ITEMS.find(i => i._id === itemId);
        await updateChecklistBadge(itemId, true, {
            uploadField: item.uploadField,
            uploadValue: fileUrl
        });

        showSuccess('Registration certificate uploaded successfully!');

        // Re-enable upload element
        if (uploadElement) {
            uploadElement.enable();
        }

    } catch (error) {
        console.error('Error uploading registration certificate:', error);
        showError('Failed to upload certificate. Please try again.');
        // Re-enable upload element on error
        if (uploadElement) {
            uploadElement.enable();
        }
    }
}

$w.onReady(async () => {
    await $w('#dataset1').onReadyAsync();
    $w('#adoptionStates').changeState('state1');

    // wixUsers.currentUser.id;

    let user = await currentMember.getMember()
        .then((member) => {

            if (member) {
                return member
            } else {
                // Member is not logged in
            }
        })
        .catch((error) => {
            console.error(error);
        });
    const userId = user._id
    if (!userId) {
        $w('#adoptionStates').changeState('state1');
        return;
    }
    linkGuestAdoptionRequestsFrontend(userId, user.loginEmail)
    try {
        // Set up filter for the current user
        await $w('#dataset1').setFilter(wixData.filter().eq('memberId', userId));

        if ($w('#dataset1').getTotalCount() > 0) {
            // Add half second delay before changing to state2
            await new Promise(resolve => setTimeout(resolve, 500));
            $w('#adoptionStates').changeState('state2');

        } else {
            $w('#adoptionStates').changeState('noEntries');
        }
    } catch (err) {
        console.error(err);
        $w('#adoptionStates').changeState('noEntries');
    }
});

$w('#repeater1').onItemReady(($item, itemData) => {
    $item('#viewButton').onClick(async () => {
        await showRequestDetails(itemData._id);
    });
});

async function showRequestDetails(requestId) {
    $w('#adoptionStates').changeState('state1');

    try {
        const req = await wixData.get('AdoptionRequests', requestId);

        // Use data directly from the adoption request
        $w('#puppyName').text = "Puppy Name: " + (req.puppyName || 'Unknown Puppy');
        $w('#puppyBreed').text = "Puppy breed: " + (req.breed || 'Unknown Breed');

        // Handle date of birth if available
        if (req.dateOfBirth) {
            $w('#puppyDOB').text = "Puppy DOB: " + new Date(req.dateOfBirth).toLocaleDateString();
        } else {
            $w('#puppyDOB').text = "Puppy DOB: Not available";
        }

        // Set puppy image if available
        if (req.pic) {
            $w('#puppyImage').src = req.pic;
        }

        // Handle different statuses
        await handleRequestStatus(req, requestId);

        // Handle invoice display if invoiceTitle is available
        await handleInvoiceDisplay(req);

        // Handle puppy name change box visibility
        await handlePuppyNameChangeBox(req, requestId);
        // Initialize puppy checklist
        await initializePuppyChecklist(req, requestId);

        $w('#adoptionStates').changeState('reservedState');
    } catch (err) {
        console.error('Request Details Error:', err);
        $w('#adoptionStates').changeState('noEntries');
    }
}

async function handleRequestStatus(req, requestId) {
    try {
        // Hide all buttons and messages first
        $w('#signBtn').hide();
        $w('#payBtn').hide();
        $w('#statusMessage').hide();
        $w('#docStatusMessage').hide();

        // Handle payment status
        switch (req.status) {
        case 'ready_for_pickup':
            // Show payment button and contract signing if available
            await showPaymentMessage(req, requestId);
            await handleDocumentStatus(req, requestId);
            break;

        case 'full_payment_done':
            showFullPaymentMessage();
            await handleDocumentStatus(req, requestId);
            break;

        case 'completed':
            showCompletedMessage();
            await handleDocumentStatus(req, requestId);
            break;

        case 'rejected':
            showRejectedMessage(req);
            await handleDocumentStatus(req, requestId);
            break;

        default:
            console.warn('Unknown payment status:', req.status);
            showDefaultMessage();
        }

    } catch (error) {
        console.error('Error handling request status:', error);
        showDefaultMessage();
    }
}

async function handleDocumentStatus(req, requestId) {
    try {
        const docStatus = req.docStatus || 'evaluation';

        switch (docStatus) {
        case 'evaluation':
            showDocEvaluationMessage();
            break;

        case 'waiting_for_signature':
            if (req.contractStatus == 'Admin Signed') {
                await handleWaitingForSignature(req, requestId);
            } else {
                showDocEvaluationMessage();
            }
            break;

        case 'waiting_contract_approval':
            showDocContractApprovalMessage();
            break;

        case 'contract_signed':
            showDocContractSignedMessage();
            break;

        default:
            console.warn('Unknown document status:', docStatus);
        }

    } catch (error) {
        console.error('Error handling document status:', error);
    }
}

function showEvaluationMessage() {
    $w('#statusMessage').text = "We are currently evaluating your adoption request. In the meantime, you can book a visit to check on the puppy!";
    $w('#statusMessage').show();
}

function showDocEvaluationMessage() {
    $w('#docStatusMessage').text = "Contract evaluation in progress. We'll notify you when it's ready for signing.";
    $w('#docStatusMessage').show();
}

async function handleWaitingForSignature(req, requestId) {
    try {
        let signingUrl = req.signLink;
        let taskStatus = null;

        // Check if we have a task ID and get its status
        if (req.taskId) {
            console.log('Checking task status for task ID:', req.taskId);
            taskStatus = await checkTaskStatus(req.taskId);
            console.log('Task status:', taskStatus);
        }

        // If task is completed, show payment button
        if (taskStatus === 'completed') {
            console.log("complete");
            return;
        }

        // If no signing URL or task ID, or task expired, generate new signing link
        if (!signingUrl || !req.taskId || taskStatus === 'expired') {
            console.log('Generating new signing link...');
            const result = await generateSigningLink(requestId);
            if (!result.success || !result.shareLink) {
                throw new Error(result.message || 'Could not generate signing link.');
            }
            signingUrl = result.shareLink;
        }

        // Show signing button
        $w('#signBtn').link = signingUrl;
        $w('#signBtn').label = 'Sign Contract';
        $w('#signBtn').target = '_blank';
        $w('#signBtn').show();

        $w('#docStatusMessage').text = "Contract is ready! Please sign the contract to proceed.";
        $w('#docStatusMessage').show();

        console.log('Signing button configured with URL:', signingUrl);

    } catch (error) {
        console.error('Error setting up signing button:', error);
        $w('#docStatusMessage').text = 'Could not load signing link. Please try again.';
        $w('#docStatusMessage').show();
    }
}

function showContractApprovalMessage() {
    $w('#statusMessage').text = "Your contract has been signed and is waiting for admin approval. We'll notify you once it's approved.";
    $w('#statusMessage').show();
}

function showDocContractApprovalMessage() {
    $w('#docStatusMessage').text = "Your contract has been signed and is waiting for admin approval. We'll notify you once it's approved.";
    $w('#docStatusMessage').show();
}

function showDocContractSignedMessage() {
    $w('#docStatusMessage').text = "Contract signed and approved! You can download your copy anytime.";
    $w('#docStatusMessage').show();
}

async function showPaymentMessage(req, requestId) {
    try {
        // Only show payment for ready_for_pickup status
        if (req.status !== 'ready_for_pickup') {
            return;
        }

        // Calculate final payment amount
        const paymentDetails = await calculateFinalPayment(req);

        if (!paymentDetails.success) {
            throw new Error(paymentDetails.error);
        }

        // Show payment details
        $w('#statusMessage').text = `Your puppy is ready for pickup! Please settle the final payment of $${paymentDetails.remainingAmount} to complete your adoption.`;
        $w('#statusMessage').show();

        // Show payment button
        $w('#payBtn').show();
        $w('#payBtn').label = `Pay $${String(paymentDetails.remainingAmount)}`;

        // Wire up the payment button
        $w('#payBtn').onClick(async () => {
            console.log(paymentDetails);
            await processFinalPaymentFlow(req, requestId, paymentDetails);
        });

    } catch (error) {
        console.error('Error setting up payment:', error);
        $w('#statusMessage').text = 'Could not load payment details. Please try again.';
        $w('#statusMessage').show();
    }
}
// Helper function to parse price string to number
function parsePrice(priceString) {
    if (!priceString) return 0;
    // Remove $ symbol, commas, and convert to number
    return parseFloat(priceString.replace(/[$,]/g, '')) || 0;
}
async function calculateFinalPayment(req) {
    try {
        // Parse price string to remove $ and convert to number
        const puppyPrice = parsePrice(req.price);

        let depositAmount = 0;

        // Get deposit amount from transaction if available
        if (req.depositTx) {
            try {
                // Query Transactions collection by adoptionRequestReference and transactionId
                const transactions = await wixData.query('Transactions')
                    .eq('adoptionRequestReference', req._id)
                    .eq('transactionId', req.depositTx)
                    .find();

                if (transactions.items.length > 0) {
                    depositAmount = transactions.items[0].amount || 0;
                } else {
                    // Fallback to deposit amount from request
                    depositAmount = req.depositAmount || 0;
                }
            } catch (err) {
                console.warn('Could not fetch deposit transaction:', err);
                // Use deposit amount from request if available
                depositAmount = req.depositAmount || 0;
            }
        } else {
            // Use deposit amount from request
            depositAmount = req.depositAmount || 0;
        }

        const remainingAmount = puppyPrice - depositAmount;

        if (remainingAmount <= 0) {
            return {
                success: false,
                error: 'No remaining payment required'
            };
        }

        return {
            success: true,
            puppyPrice: puppyPrice,
            depositAmount: depositAmount,
            remainingAmount: remainingAmount
        };

    } catch (error) {
        console.error('Error calculating final payment:', error);
        return {
            success: false,
            error: 'Could not calculate payment amount'
        };
    }
}

async function processFinalPaymentFlow(req, requestId, paymentDetails) {
    try {
        // Disable payment button
        $w('#payBtn').disable();
        $w('#payBtn').label = 'Processing...';

        // Create payment
        const payment = await createFinalPayment(paymentDetails.remainingAmount, req.puppyId);

        // Start payment process
        const result = await wixPayFrontend.startPayment(payment.id, {
            skipUserInfoPage: false,
            showThankYouPage: true
        });

        if (result.status === 'Successful') {
            // Get user info from payment result
            const userInfo = result.userInfo || {};

            // Process the final payment
            const finalResult = await processFinalPayment(
                req.puppyId,
                req.memberId,
                result.transactionId,
                result.payment.amount,
                userInfo,
                req._id // Pass the adoption request ID
            );

            if (finalResult.success) {
                showSuccess('Final payment processed successfully!');
                // Refresh the page or update status
                await refreshRequestStatus(requestId);
            } else {
                throw new Error(finalResult.error);
            }
        } else {
            // Payment was not successful // Get user info from payment result

            // throw new Error('Payment was not completed. Please try again.');
        }

    } catch (error) {
        console.error('Final payment error:', error);
        showError('Payment failed: ' + error.message);
    } finally {
        // Re-enable payment button
        $w('#payBtn').enable();
        $w('#payBtn').label = `Pay $${String(paymentDetails.remainingAmount)}`;
    }
}

function showFullPaymentMessage() {
    $w('#statusMessage').text = "Congratulations! Payment received. We're working out the final details with our admin team.";
    $w('#statusMessage').show();
}

function showCompletedMessage() {
    $w('#statusMessage').text = "Adoption completed! Thank you for choosing us.";
    $w('#statusMessage').show();
}

function showRejectedMessage(req) {
    let message = "Your adoption request has been rejected. We will setup a new contract";
    if (req.rejectionNote) {
        message += ` Reason: ${req.rejectionNote}`;
    }
    $w('#statusMessage').text = message;
    $w('#statusMessage').show();
}

function showDefaultMessage() {
    $w('#statusMessage').text = "Something went wrong. Please contact support.";
    $w('#statusMessage').show();
}

function showSuccess(message) {
    // You can implement a toast or notification system here
    console.log('Success:', message);
    $w('#statusMessage').text = message;
    $w('#statusMessage').show();
}

function showError(message) {
    // You can implement a toast or notification system here
    console.error('Error:', message);
    $w('#statusMessage').text = message;
    $w('#statusMessage').show();
}

// Optional: Add a refresh function to check status again
async function refreshRequestStatus(requestId) {
    try {
        const req = await wixData.get('AdoptionRequests', requestId);
        await handleRequestStatus(req, requestId);
    } catch (error) {
        console.error('Error refreshing request status:', error);
    }
}

// Optional: Add a button to manually refresh status
// $w('#refreshBtn').onClick(() => {
//     refreshRequestStatus(currentRequestId);
// });

/**
 * Handles displaying the invoice URL if available
 * @param {Object} req - The adoption request object
 */
async function handleInvoiceDisplay(req) {
    try {
        // Check if invoiceTitle field exists and has a value
        if (!req.invoiceTitle) {
            // Hide invoice button if no invoice title
            $w('#invoiceBtn').hide();
            return;
        }

        console.log('Invoice title found:', req.invoiceTitle);

        // Show loading state
        $w('#invoiceBtn').show();
        $w('#invoiceBtn').label = 'Loading Invoice...';
        $w('#invoiceBtn').disable();

        // Get invoice preview URL
        const invoiceUrl = await getInvoicePreviewUrlByTitle(req.invoiceTitle);

        if (invoiceUrl) {
            // Configure invoice button
            $w('#invoiceBtn').link = invoiceUrl;
            $w('#invoiceBtn').label = 'View Invoice';
            $w('#invoiceBtn').target = '_blank';
            $w('#invoiceBtn').enable();

            console.log('Invoice URL configured:', invoiceUrl);
        } else {
            // Hide button if no invoice found
            $w('#invoiceBtn').hide();
            console.log('No invoice found for title:', req.invoiceTitle);
        }

    } catch (error) {
        console.error('Error handling invoice display:', error);
        // Hide invoice button on error
        $w('#invoiceBtn').hide();
    }
}

/**
 * Handles displaying and managing the puppy name change box
 * @param {Object} req - The adoption request object
 * @param {String} requestId - The adoption request ID
 */
async function handlePuppyNameChangeBox(req, requestId) {
    try {
        // Check if puppy is in adopt stage (completed status or Adopted availability)
        //const isAdopted = req.status === 'completed' || req.availability === 'Adopted';
        const isAdopted = true;
        // Try to find the name change box elements (assuming they exist in the UI)
        // Common element IDs might be: puppyNameChangeBox, puppyNameChangeInput, puppyNameChangeBtn
        let nameChangeBox, nameChangeInput, nameChangeBtn;

        try {
            nameChangeBox = $w('#puppyNameChangeBox');
            nameChangeInput = $w('#puppyNameChangeInput');
            nameChangeBtn = $w('#puppyNameChangeBtn');
        } catch (e) {
            // Elements might not exist or have different IDs
            console.warn('Puppy name change elements not found:', e.message);
            return;
        }

        if (!nameChangeBox || !nameChangeInput || !nameChangeBtn) {
            // Elements don't exist
            return;
        }

        // Try to get vaccination records button
        let vaccinationRecordsBtn;
        try {
            vaccinationRecordsBtn = $w('#vaccinationRecordsBtn');
        } catch (e) {
            console.warn('Vaccination records button not found:', e.message);
        }

        if (isAdopted) {
            // Show the name change box
            nameChangeBox.expand();

            // Set current puppy name in the input
            nameChangeInput.value = req.puppyName || '';

            // Wire up the button click handler
            nameChangeBtn.onClick(async () => {
                await updatePuppyName(requestId, nameChangeInput.value);
            });

            // Show and wire up vaccination records button
            if (vaccinationRecordsBtn) {
                vaccinationRecordsBtn.show();
                vaccinationRecordsBtn.onClick(async () => {
                    await openVaccinationRecordsLightbox(requestId);
                });
            }
        } else {
            // Hide the box if not in adopt stage
            nameChangeBox.collapse();
            if (vaccinationRecordsBtn) {
                vaccinationRecordsBtn.hide();
            }
        }
    } catch (error) {
        console.error('Error handling puppy name change box:', error);
    }
}

/**
 * Updates the puppy name in the adoption request
 * @param {String} requestId - The adoption request ID
 * @param {String} newName - The new puppy name
 */
async function updatePuppyName(requestId, newName) {
    try {
        if (!newName || !newName.trim()) {
            showError('Please enter a valid puppy name');
            return;
        }

        // Get the existing request to preserve all fields
        const existingRequest = await wixData.get('AdoptionRequests', requestId);
        if (!existingRequest) {
            throw new Error('Adoption request not found');
        }

        // Update with full object to avoid losing information
        const updatedRequest = {
            ...existingRequest,
            puppyName: newName.trim(),
            badge1: true,
            _updatedDate: new Date()
        };

        await wixData.update('AdoptionRequests', updatedRequest);

        // Update the displayed puppy name
        $w('#puppyName').text = "Puppy Name: " + newName.trim();
        $w('#checklistRepeater').forEachItem(($item, itemData, index) => {
            if (index == 0) {
                $item('#checklistBadge').show();
                $item('#checklistCheckbox').hide();
            }

        });
        // Clear the input field
        const nameChangeInput = $w('#puppyNameChangeInput');
        if (nameChangeInput) {
            nameChangeInput.value = newName.trim();
        }

    } catch (error) {
        console.error('Error updating puppy name:', error);
        showError('Failed to update puppy name: ' + error.message);
    }
}

/**
 * Opens the vaccination records lightbox
 * @param {String} requestId - The adoption request ID
 */
async function openVaccinationRecordsLightbox(requestId) {
    try {
        // Open the lightbox with the request ID
        await wixWindowFrontend.openLightbox('VaccinationRecordsLightbox', {
            requestId: requestId
        });
    } catch (error) {
        console.error('Error opening vaccination records lightbox:', error);
        showError('Failed to open vaccination records. Please try again.');
    }
}
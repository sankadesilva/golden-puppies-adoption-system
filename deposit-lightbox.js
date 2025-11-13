import { lightbox } from 'wix-window-frontend';
import wixUsers from 'wix-users';
import wixPayFrontend from 'wix-pay-frontend';
import wixData from 'wix-data';
import { createDepositPayment, processDeposit } from 'backend/payDeposit.web.js';

let puppyId;
let userId = null; // Make userId optionalmakeDepositButton

$w.onReady(() => {
    const context = lightbox.getContext();
    puppyId = context?.puppyId;

    // Check if user is logged in, but don't require it
    try {
        const currentUser = wixUsers.currentUser;
        if (currentUser && currentUser.id) {
            userId = currentUser.id;
        }
    } catch (err) {
        // User not logged in, continue without userId
        console.log('User not logged in, proceeding as guest');
    }

    if (!puppyId) {
        // $w('#statusText').text = 'Missing puppy information.';
        // $w('#statusText').show();
        $w('#makeDepositButton').disable();
    } else {
        // Hide status text if puppy info is available
        //  $w('#statusText').hide();

        // Load and display puppy rich content
        loadPuppyRichContent();
    }
});

// Function to load puppy rich content from collection
async function loadPuppyRichContent() {
    try {
        const results = await wixData
            .query("Properties") // Assuming your collection is named "Puppies"
            .eq("_id", puppyId)
            .find();

        if (results.items.length > 0) {
            const puppyData = results.items[0];
            console.log("richconten",puppyData.popupContent);
             $w("#richContentViewer1").content = puppyData.popupContent;
        }
    } catch (err) {
        console.error('Error loading puppy rich content:', err);
    }
}

$w('#makeDepositButton').onClick(async (event) => {
    /// $w('#statusText').hide();
    $w('#makeDepositButton').disable();
    $w('#makeDepositButton').label = 'Processing...';

    try {
        const puppyItems = await wixData
            .query("Properties") // Assuming your collection is named "Puppies"
            .eq("_id", puppyId)
            .find();

        const puppyData = puppyItems.items[0];
        let depositAmount;
        if (puppyData.breed == "Golden Retriever") {
            depositAmount = 250;
        } else if (puppyData.breed == "Goldendoodle") {
            depositAmount = 200;
        }

        // Create payment
        const payment = await createDepositPayment(depositAmount,puppyData.breed);

        // Start payment process
        const result = await wixPayFrontend.startPayment(payment.id, {
            skipUserInfoPage: false,
            showThankYouPage: true
        });

        if (result.status === 'Successful') {
            // Get user info from payment result
            const userInfo = result.userInfo || {};
            // 3. Create adoption request with all required fields
            const requestTest = {
                event: result
            };

            //            await wixData.insert('AdoptionRequests', requestTest);
            let depositNote = $w('#textBox24').value;
            // Process the deposit (userId can be null for guest users)
            const { requestId } = await processDeposit(
                puppyId,
                userId, // This can be null for guest users
                result.transactionId,
                result.payment.amount,
                userInfo,
                depositNote
            );

            // Close lightbox with success
            lightbox.close({
                success: true,
                requestId: requestId,
                message: 'Deposit processed successfully!',
                isGuestUser: !userId, // Pass whether user was guest or member
                userInfo: userInfo // Pass user info for guest users
            });
        } else {
            // Payment was not successful
            // $w('#statusText').text = 'Payment was not completed. Please try again.';
            //  $w('#statusText').show();
            $w('#makeDepositButton').enable();
            $w('#makeDepositButton').label = 'Make Deposit';
        }
    } catch (err) {
        console.error('Deposit error:', err);

        // Show user-friendly error message
        let errorMessage = 'Reservation failed. Please try again.';

        if (err.message) {
            if (err.message.includes('Puppy is no longer available')) {
                errorMessage = 'Sorry, this puppy is no longer available.';
            } else if (err.message.includes('Puppy not found')) {
                errorMessage = 'Puppy information not found.';
            } else if (err.message.includes('payment')) {
                errorMessage = 'Payment processing failed. Please try again.';
            }
        }

        // $w('#statusText').text = errorMessage;
        // $w('#statusText').show();
        $w('#makeDepositButton').enable();
        $w('#makeDepositButton').label = 'Make Deposit';
    }
});
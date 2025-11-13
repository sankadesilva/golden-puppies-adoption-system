import wixLocationFrontend from "wix-location-frontend";
import wixData from 'wix-data';
import { generateSigningLinkAdmin, checkTaskStatus, getRequestTasks, getTemplates, getTaskDownloadLink } from 'backend/dottedsign.web.js';
import {
    getAdoptionRequests,
    updateAdoptionRequestStatus,
    updatePuppyAvailability,
    addAdminNote,
    rejectContractAndCreateNew,
    getAdoptionStatistics,
    getAdoptionRequestDetails,
    createManualAdoptionRequest
} from 'backend/adminFunctions.web.js';

// State management
let adoptionRequests = [];
let selectedRequest = null;
let templates = [];

// DOM elements
let multistateBox;
let requestsRepeater;
let templateDropdown;
let contractTaskBtn;
let viewContractBtn;
let rejectContractBtn;
let approveFinalizeBtn;
let approveContractBtn;
let markSignedBtn;
let downloadContractBtn;
let noteTextarea;
let rejectionNoteContainer;
let transactionsRepeater;
let addManualRequestBtn;
let puppyDropdown;
let selectedPuppyInfo;
let selectedPuppyName;
let selectedPuppyBreed;
let selectedPuppyChipNumber;
let selectedPuppyPrice;
let firstName;
let lastName;
let email;
let phone;
let address;

let depositDate;
let depositAmount;

let submitManualRequestBtn;

let backToRequestsBtn;

// Initialize the page
$w.onReady(function () {
    // Get DOM elements
    multistateBox = $w('#multistateBox');
    requestsRepeater = $w('#requestsRepeater');
    templateDropdown = $w('#templateDropdown');
    contractTaskBtn = $w('#contractTaskBtn');
    viewContractBtn = $w('#viewContractBtn');
    rejectContractBtn = $w('#rejectContractBtn');
    approveFinalizeBtn = $w('#approveFinalizeBtn');
    approveContractBtn = $w('#approveContractBtn');
    downloadContractBtn = $w('#downloadContractBtn');
    // markSignedBtn removed - webhook will handle admin signing
    noteTextarea = $w('#noteTextarea');
    rejectionNoteContainer = $w('#rejectionNoteContainer');
    transactionsRepeater = $w('#transactionsRepeater');

    // Manual request elements
    addManualRequestBtn = $w('#addManualRequestBtn');
    puppyDropdown = $w('#puppyDropdown');
    selectedPuppyInfo = $w('#selectedPuppyInfo');
    selectedPuppyName = $w('#selectedPuppyName');
    selectedPuppyBreed = $w('#selectedPuppyBreed');
    selectedPuppyChipNumber = $w('#selectedPuppyChipNumber');
    selectedPuppyPrice = $w('#selectedPuppyPrice');
    firstName = $w('#firstName');
    lastName = $w('#lastName');
    email = $w('#email');
    phone = $w('#phone');
    address = $w('#address');

    depositDate = $w('#depositDate');
    depositAmount = $w('#depositAmount');

    submitManualRequestBtn = $w('#submitManualRequestBtn');

    backToRequestsBtn = $w('#backToRequestsBtn');

    // Set up event handlers
    setupEventHandlers();

    // Load initial data
    loadAdoptionRequests();
});

function setupEventHandlers() {
    // Template dropdown change
    templateDropdown.onChange(() => {
        const selectedTemplate = templateDropdown.value;
        contractTaskBtn.enable();
    });

    // Contract task button
    contractTaskBtn.onClick(() => {
        if (selectedRequest && templateDropdown.value) {
            setupContractTask();
        }
    });

    // View contract button
    viewContractBtn.onClick(() => {
        if (selectedRequest && selectedRequest.adminSignLink) {
            viewContractBtn.link = selectedRequest.adminSignLink;
            // wixLocationFrontend.to(selectedRequest.signLink);
        } else if (selectedRequest && selectedRequest.signLink) {
            viewContractBtn.link = selectedRequest.signLink;
        }
    });

    // Reject contract button
    rejectContractBtn.onClick(() => {
        if (selectedRequest && $w('#noteTextarea').valid) {
            rejectContract();
        }
    });

    // Approve contract button (new)
    approveContractBtn.onClick(() => {
        if (selectedRequest) {
            approveContract();
        }
    });

    // markSignedBtn removed - webhook will handle admin signing automatically

    // Approve and finalize button
    approveFinalizeBtn.onClick(() => {
        if (selectedRequest) {
            approveAndFinalize();
        }
    });

    // Download contract button - link is set in renderRequestDetails when contract is signed
    // No onClick handler needed since we set the link property

    // Manual request button
    addManualRequestBtn.onClick(() => {
        showManualRequestState();
    });

    // Back to requests button
    backToRequestsBtn.onClick(() => {
        multistateBox.changeState('state2');
    });

    // Submit manual request button
    submitManualRequestBtn.onClick(() => {
        submitManualRequest();
    });

    // Puppy dropdown change
    puppyDropdown.onChange(() => {
        updateSelectedPuppyInfo();
    });

    // Back to list button
    // $w('#backToListBtn').onClick(() => {
    //     selectedRequest = null;
    //     multistateBox.changeState('state2');
    // });
}

async function loadAdoptionRequests() {
    try {
        multistateBox.changeState('state1');

        // Load adoption requests using backend function
        const requestsResult = await getAdoptionRequests();
        if (!requestsResult.success) {
            throw new Error(requestsResult.error);
        }

        adoptionRequests = requestsResult.requests;

        // Load templates for dropdown
        await loadTemplates();

        multistateBox.changeState('state2');
        renderRequestsList();

    } catch (error) {
        console.error('Error loading adoption requests:', error);
        showError('Failed to load adoption requests');
    }
}

async function loadTemplates() {
    try {
        const templatesResult = await getTemplates();
        if (!templatesResult.success) {
            throw new Error(templatesResult.error);
        }

        templates = templatesResult.templates;

        // Populate dropdown
        let options;
        options = templates.map(t => ({
            label: t.name,
            value: String(t.id)
        }));
        templateDropdown.options = options;

    } catch (error) {
        console.error('Error loading templates:', error);
        showError('Failed to load templates');
    }
}

function renderRequestsList() {
    // Set the repeater data
    requestsRepeater.data = adoptionRequests;
}

// Repeater item ready function
$w('#requestsRepeater').onItemReady(($item, itemData, index) => {
    // Set puppy name
    $item('#puppyName').text = itemData.puppyName || 'Unknown Puppy';

    // Set status
    $item('#requestStatus').text = getStatusDisplay(itemData.status);

    // Set email
    $item('#applicantEmail').text = itemData.email || 'No email';

    // Set up view details button
    $item('#viewDetailsBtn').onClick(() => {
        selectedRequest = itemData;
        multistateBox.changeState('reservedState');
        renderRequestDetails();
    });
});
// Transaction repeater item ready function
$w('#transactionsRepeater').onItemReady(($item, itemData, index) => {
    // Set transaction ID
    $item('#transactionId').text = itemData.transactionId || 'No ID';

    // Set amount
    $item('#transactionAmount').text = `$${itemData.amount || '0'}`;

    // Set date
    if (itemData.transactionDate) {
        const date = new Date(itemData.transactionDate);
        $item('#transactionDate').text = date.toLocaleDateString();
    } else {
        $item('#transactionDate').text = 'No date';
    }

});

async function renderRequestDetails() {
    if (!selectedRequest) return;

    // Puppy details with prefixes
    $w('#pupname').text = `Puppy Name: ${selectedRequest.puppyName || 'Unknown Puppy'}`;
    $w('#puppyBreed').text = `Breed: ${selectedRequest.breed || 'Unknown Breed'}`;
    $w('#puppyPrice').text = `Price: ${selectedRequest.price || '0'}`;
     $w('#applicantAddress').text = `Address: ${selectedRequest.address || 'Not Available'}`;
selectedPuppyChipNumber.text =  `Chip Number: ${String(selectedRequest.chipNumber) || 'Not Available'}`;
    if (selectedRequest.pic) {
        $w('#puppyImage').src = selectedRequest.pic;
    }

    // Applicant details with prefixes (using new fields)
    $w('#applicantName').text = `User Name: ${selectedRequest.firstName || ''} ${selectedRequest.lastName || ''}`.trim() || 'Unknown User';
    $w('#applicantEmail2').text = `User Email: ${selectedRequest.email || 'No email'}`;
    $w('#applicantPhone').text = `User Phone: ${selectedRequest.phone || 'No phone'}`;

    // Status with prefix
    $w('#requestStatus2').text = getStatusDisplay(selectedRequest.status);
    $w('#docStatus').text = `Contract Status: ${getDocStatusDisplay(selectedRequest.docStatus || 'evaluation')} `;
    $w('#availabilityStatus').text = `Availability: ${getAvailabilityDisplay(selectedRequest.availability)}`;

    // Show/hide rejection note based on status (if rejectionNote field exists)
    if (selectedRequest.status === 'rejected' && selectedRequest.rejectionNote) {
        //   $w('#rejectionNote').text = `Rejection Note: ${selectedRequest.rejectionNote}`;
        rejectionNoteContainer.show();
    } else {
        rejectionNoteContainer.hide();
    }
    
    // Load and display transaction details
    await loadTransactionDetails(selectedRequest._id);
     // If contract is completed, generate download link
    if (selectedRequest.docStatus === 'contract_signed' && selectedRequest.taskId) {
        await generateDownloadLink();
    }
   
    
    // Update button states based on status
    updateButtonStates();
}
async function loadTransactionDetails(requestId) {
    try {
        // Query transactions for this adoption request
        const transactions = await wixData.query('Transactions')
            .eq('adoptionRequestReference', requestId)
            .ascending('transactionDate')
            .find();

        // Set the repeater data
        transactionsRepeater.data = transactions.items;

        console.log('Loaded transactions:', transactions.items);

    } catch (error) {
        console.error('Error loading transaction details:', error);
        // Set empty data if there's an error
        transactionsRepeater.data = [];
    }
}

function updateButtonStates() {
    if (!selectedRequest) return;

    const status = selectedRequest.status;
    const docStatus = selectedRequest.docStatus || 'evaluation';
    const hasContract = selectedRequest.signLink && selectedRequest.taskId;

    // Hide all buttons first
    contractTaskBtn.hide();
    viewContractBtn.hide();
    rejectContractBtn.hide();
    approveFinalizeBtn.hide();
    approveContractBtn.hide();
    downloadContractBtn.hide();

    // Show buttons based on payment status
    switch (status) {
    case 'ready_for_pickup':
        // No buttons needed for completed status
        break;

    case 'full_payment_done':
        // Show approve finalize button when full payment is done
        approveFinalizeBtn.show();
        approveFinalizeBtn.enable();
        approveFinalizeBtn.label = 'Mark as Picked Up';
        break;

    case 'completed':
        // No buttons needed for completed status
        break;

    case 'rejected':
        // Show contract task button for rejected status (can create new contract)
        contractTaskBtn.show();
        contractTaskBtn.enable();
        contractTaskBtn.label = 'Setup New Contract Task';
        templateDropdown.show();
        break;
    }

    // Show document-related buttons based on docStatus
    switch (docStatus) {
    case 'evaluation':
        // Show contract task button for evaluation status
        contractTaskBtn.show();
        contractTaskBtn.enable();
        contractTaskBtn.label = 'Setup Contract Task';
        break;

    case 'waiting_for_signature':
        // Show view contract button when waiting for signature
        viewContractBtn.show();
        viewContractBtn.enable();
        if (selectedRequest && selectedRequest.adminSignLink) {
            viewContractBtn.link = selectedRequest.adminSignLink;
        } else if (selectedRequest && selectedRequest.signLink) {
            viewContractBtn.link = selectedRequest.signLink;
        }
        templateDropdown.hide();
        break;

    case 'waiting_contract_approval':
        // Show approve/reject buttons when contract needs admin approval
        approveContractBtn.show();
        approveContractBtn.enable();
        rejectionNoteContainer.show();
        rejectContractBtn.enable();
        viewContractBtn.show();
        viewContractBtn.enable();
        if (selectedRequest && selectedRequest.adminSignLink) {
            viewContractBtn.link = selectedRequest.adminSignLink;
        } else if (selectedRequest && selectedRequest.signLink) {
            viewContractBtn.link = selectedRequest.signLink;
        }
        templateDropdown.hide();
        break;

    case 'contract_signed':
        // Contract is signed, show download button
        // Link should already be set in renderRequestDetails via generateDownloadLink()
        downloadContractBtn.show();
        downloadContractBtn.enable();
        if (selectedRequest.downloadLink) {
            downloadContractBtn.link = selectedRequest.downloadLink;
            downloadContractBtn.target = '_blank';
        }
        break;
    }
}

function getStatusDisplay(status) {
    const statusMap = {
        'ready_for_pickup': 'Ready for Pickup',
        'full_payment_done': 'Full Payment Done',
        'completed': 'Completed',
        'rejected': 'Rejected'
    };
    return statusMap[status] || status;
}

function getDocStatusDisplay(docStatus) {
    const docStatusMap = {
        'evaluation': 'Evaluation',
        'waiting_for_signature': 'Waiting for Signature',
        'contract_signed': 'Contract Signed'
    };
    return docStatusMap[docStatus] || docStatus;
}

function getAvailabilityDisplay(availability) {
    const availabilityMap = {
        'reserved': 'Reserved',
        'adopted': 'Adopted',
        'available': 'Available',
        'Reserved': 'Reserved',
        'Adopted': 'Adopted',
        'Available': 'Available'
    };
    return availabilityMap[availability] || availability;
}

async function setupContractTask() {
    try {
        contractTaskBtn.disable();
        contractTaskBtn.label = 'Setting up contract...';

        const templateId = templateDropdown.value;

        if (!templateId) {
            showError('Please select a template first.');
            return;
        }

        // Call backend to create contract task
        console.log(templateId);
        const result = await generateSigningLinkAdmin(selectedRequest._id, Number(templateId));

        if (result.success) {
            // Update the selected request with new contract info
            selectedRequest.signLink = result.shareLink;
            selectedRequest.taskId = result.taskId;
            selectedRequest.templateId = result.templateId;
            selectedRequest.templateName = result.templateName;

            // Update docStatus to waiting for signature
            const statusResult = await updateAdoptionRequestStatus(selectedRequest._id, selectedRequest.status, 'Reserved', { docStatus: 'waiting_for_signature' });
            if (!statusResult.success) {
                throw new Error(statusResult.error);
            }
            selectedRequest.docStatus = 'waiting_for_signature';

            // Update availability to Reserved (for frontend use)
            selectedRequest.availability = 'Reserved';

            // Refresh the display
            renderRequestDetails();
            updateButtonStates();

            showSuccess('Contract task created successfully!');

            // Open the signing link in a new window
            //   wixLocationFrontend.to(result.shareLink);

        } else {
            throw new Error(result.error || 'Failed to create contract task');
        }

    } catch (error) {
        console.error('Error setting up contract task:', error);
        showError('Failed to set up contract task: ' + error.message);
    } finally {
        contractTaskBtn.enable();
        contractTaskBtn.label = 'Setup Contract Task';
    }
}

// markContractAsSigned function removed - webhook will handle admin signing automatically

async function approveContract() {
    try {
        approveContractBtn.disable();
        approveContractBtn.text = 'Approving...';

        // Update docStatus to contract signed
        const statusResult = await updateAdoptionRequestStatus(selectedRequest._id, selectedRequest.status, 'Reserved', { docStatus: 'contract_signed' });
        if (!statusResult.success) {
            throw new Error(statusResult.error);
        }
        selectedRequest.docStatus = 'contract_signed';

        // Refresh the display
        renderRequestDetails();
        updateButtonStates();

        showSuccess('Contract approved! Waiting for final payment.');

    } catch (error) {
        console.error('Error approving contract:', error);
        showError('Failed to approve contract: ' + error.message);
    } finally {
        approveContractBtn.enable();
        approveContractBtn.text = 'Approve Contract';
    }
}

async function rejectContract() {
    try {
        const note = noteTextarea.value.trim();

        // Validate note field
        if (!note) {
            showError('Please provide a rejection note');
            return;
        }

        // Disable reject button during processing
        rejectContractBtn.disable();
        rejectContractBtn.text = 'Rejecting...';

        // Use backend function to reject contract and reset to evaluation
        const result = await rejectContractAndCreateNew(selectedRequest._id, note);

        if (result.success) {
            // Clear the note textarea
            noteTextarea.value = '';

            // Refresh the selected request data
            const requestResult = await getAdoptionRequestDetails(selectedRequest._id);
            if (requestResult.success) {
                selectedRequest = requestResult.request;
            }

            // Refresh the display
            renderRequestDetails();
            updateButtonStates();

            showSuccess('Contract rejected and reset to evaluation');

        } else {
            throw new Error(result.error || 'Failed to reject contract');
        }

    } catch (error) {
        console.error('Error rejecting contract:', error);
        showError('Failed to reject contract: ' + error.message);
    } finally {
        // Re-enable reject button
        rejectContractBtn.enable();
        rejectContractBtn.text = 'Reject Contract';
    }
}

async function approveAndFinalize() {
    try {
        approveFinalizeBtn.disable();
        approveFinalizeBtn.text = 'Finalizing...';

        // Update request status to completed
        const statusResult = await updateAdoptionRequestStatus(selectedRequest._id, 'completed', 'Adopted');
        if (!statusResult.success) {
            throw new Error(statusResult.error);
        }
        selectedRequest.status = 'completed';

        // Update puppy availability to Adopted in Properties collection
        if (selectedRequest.puppyId) {
            const availabilityResult = await updatePuppyAvailability(selectedRequest.puppyId, 'Adopted');
            if (!availabilityResult.success) {
                console.warn('Failed to update puppy availability:', availabilityResult.error);
            }
        }

        // Update frontend display
        selectedRequest.availability = 'Adopted';

        // Refresh the display
        renderRequestDetails();
        updateButtonStates();

        showSuccess('Adoption finalized! Puppy has been handed over successfully.');

    } catch (error) {
        console.error('Error finalizing adoption:', error);
        showError('Failed to finalize adoption: ' + error.message);
    } finally {
        approveFinalizeBtn.enable();
        approveFinalizeBtn.text = 'Approve & Finalize';
    }
}

async function generateDownloadLink() {
    try {
        if (!selectedRequest || !selectedRequest.taskId) {
            return; // No task ID, can't generate link
        }

        // Check if we already have a download link cached
        if (selectedRequest.downloadLink) {
            return; // Already have the link
        }

        // Get download link from backend
        const result = await getTaskDownloadLink(selectedRequest.taskId, 'task');

        // Log the full result object to see its structure
        console.log('Full result object from getTaskDownloadLink:', result);
        console.log('Result.downloadLink:', result.downloadLink);
        console.log('Result.downloadLink type:', typeof result.downloadLink);

        if (result.success && result.downloadLink) {
            // The downloadLink is an object with a 'task' property containing the URL
            let downloadLinkString = null;
            
            if (typeof result.downloadLink === 'object') {
                // Extract the URL from the task property
                downloadLinkString = result.downloadLink.task || 
                                    result.downloadLink.url || 
                                    result.downloadLink.link || 
                                    result.downloadLink.download_link ||
                                    result.downloadLink.href;
                
                console.log('Extracted downloadLinkString from object:', downloadLinkString);
            } else if (typeof result.downloadLink === 'string') {
                // If it's already a string, use it directly
                downloadLinkString = result.downloadLink;
            }
            
            // Validate it's a string before using
            if (!downloadLinkString || typeof downloadLinkString !== 'string') {
                console.error('Download link is not a valid string:', downloadLinkString);
                console.error('Type:', typeof downloadLinkString);
                console.error('Full downloadLink object:', result.downloadLink);
                return; // Can't use it if it's not a string
            }
            
            // Store the download link in selectedRequest for use in updateButtonStates
            selectedRequest.downloadLink = downloadLinkString;
            
            // Set the link on the button
            console.log('Setting button link to:', downloadLinkString);
            downloadContractBtn.link = downloadLinkString;
            downloadContractBtn.target = '_blank';
            
            console.log('Download link generated and attached to button');
        } else {
            console.error('Failed to get download link. Result:', result);
            console.error('Error:', result.error);
            // Don't throw error here - just log it, button will still show but won't have link
        }

    } catch (error) {
        console.error('Error generating download link:', error);
        // Don't throw error here - just log it
    }
}

// Manual Request Functions
async function showManualRequestState() {
    try {
        // Set default date to today
        const today = new Date().toISOString().split('T')[0];
        depositDate.value = today;

        // Set default deposit amount
        depositAmount.value = '200';

        // Clear form fields
        clearManualRequestForm();

        // Load available puppies
        await loadAvailablePuppies();

        // Show the manual request state
        multistateBox.changeState('manualRequestState');

    } catch (error) {
        $w('#submitManualRequestBtn').hide();
        console.error('Error showing manual request state:', error);
        showErrorManualState('Failed to load manual request form');
    }
}

function clearManualRequestForm() {
    puppyDropdown.value = '';
    firstName.value = '';
    lastName.value = '';
    email.value = '';
    phone.value = '';
    address.value = '';
    depositAmount.value = '200'; // Reset to default

    selectedPuppyInfo.hide();
}

async function loadAvailablePuppies() {
    try {
        // Query for available puppies
        const puppies = await wixData.query('Properties')
            .eq('availability', 'Available')
            .find();

        // Populate dropdown
        const options = [
            { label: 'Choose a puppy...', value: '' }
        ];

        puppies.items.forEach(puppy => {
            options.push({
                label: `${puppy.title} - ${puppy.breed}`,
                value: puppy._id,
                puppyData: puppy // Store the full puppy data
            });
        });

        puppyDropdown.options = options;

    } catch (error) {
        console.error('Error loading available puppies:', error);
        showErrorManualState('Failed to load available puppies');
    }
}

function updateSelectedPuppyInfo() {
    const selectedPuppyId = puppyDropdown.value;

    if (!selectedPuppyId) {
        selectedPuppyInfo.hide();

        return;
    }

    // Find the selected puppy data from the dropdown options
    const selectedOption = puppyDropdown.options.find(opt => opt.value === selectedPuppyId);
    if (selectedOption && selectedOption.puppyData) {
        const puppy = selectedOption.puppyData;

        selectedPuppyName.text = puppy.title || 'Unknown';
        selectedPuppyBreed.text = puppy.breed || 'Unknown';
        
        selectedPuppyPrice.text = `$${puppy.price || '0'}`;

        selectedPuppyInfo.show();
    }
}

async function submitManualRequest() {
    try {
        // Get form values
        const formData = {
            puppyId: puppyDropdown.value,
            firstName: firstName.value,
            lastName: lastName.value,
            email: email.value,
            phone: phone.value,
            address: address.value,
            depositAmount: parseFloat(depositAmount.value) ,
            depositDate: depositDate.value,

        };

        // Validate required fields
        if (!formData.puppyId || !formData.firstName || !formData.lastName ||
            !formData.email || !formData.phone || !formData.address || !formData.depositAmount || !formData.depositDate) {
            showErrorManualState('Please fill in all required fields');
            return;
        }

        // Disable submit button during processing
        submitManualRequestBtn.disable();
        $w('#err').hide();
        submitManualRequestBtn.text = 'Creating...';

        // Call backend function to create manual request
        const result = await createManualAdoptionRequest(formData);

        if (result.success) {
            showSuccessManualState('Manual adoption request created successfully!');

            // Return to requests list
            multistateBox.changeState('state1');

            // Refresh the adoption requests list
            await loadAdoptionRequests();
        } else {
             showErrorManualState('Failed to create manual request')
            throw new Error(result.error || 'Failed to create manual request');
           
        }

    } catch (error) {
        console.error('Error creating manual request:', error);
        showErrorManualState('Failed to create manual request: ' + error.message);
    } finally {
        // Re-enable submit button
        submitManualRequestBtn.enable();
        submitManualRequestBtn.text = 'Create Request';
    }
}

// Utility functions
function showSuccess(message) {
    // You can implement a toast or notification system here
    console.log('Success:', message);
}

function showError(message) {
    // You can implement a toast or notification system here
    console.error('Error:', message);
}

// Utility functions
function showSuccessManualState(message) {
    // You can implement a toast or notification system here
    console.log('Success:', message);
}

function showErrorManualState(message) {
    // You can implement a toast or notification system here
    console.error('Error:', message);
    $w('#err').show();
}
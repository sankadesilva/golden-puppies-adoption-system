# Admin Page for Adoption Requests

## Overview

The admin page provides a comprehensive interface for managing puppy adoption requests, including contract management through DottedSign integration. This page allows administrators to view, process, and manage the entire adoption workflow.

## Features

### Multi-State Interface

1. **Loading State** - Shows while data is being fetched
2. **List State** - Displays all adoption requests with pagination
3. **Details State** - Shows detailed information about a specific request

### Statistics Dashboard

Real-time statistics showing:
- Total adoption requests
- Requests under evaluation
- Waiting for signature
- Waiting for final payment
- Completed adoptions

### Request Management

#### List View
- Puppy name
- Request status
- Applicant email
- View details button

#### Detailed View
- **Puppy Information**: Name, breed, age, price, status, availability
- **Applicant Information**: Name, email, phone, financial details
- **Admin Actions**: Contract management tools

### Contract Management

#### Template Selection
- Dropdown populated with available DottedSign templates
- Templates fetched from DottedSign API

#### Action Buttons

1. **Setup Contract Task**
   - Creates a new DottedSign signing task
   - Generates share link for client
   - Updates request status to "waiting_for_signature"
   - Updates puppy availability to "Reserved"

2. **View Contract**
   - Opens the DottedSign share link in a new window
   - Only available when contract exists

3. **Reject Contract**
   - Available only when contract is signed
   - Opens modal for rejection note
   - Creates new signing task for client
   - Resets status to "evaluation"

4. **Approve & Finalize**
   - Available when contract is signed
   - Updates status to "completed"
   - Updates puppy availability to "Adopted"

### Status Workflow

1. **Evaluation** - Initial state when user reserves puppy
2. **Waiting for Signature** - Contract task created, waiting for client signature
3. **Waiting for Final Payment** - Contract signed, waiting for full payment
4. **Completed** - Adoption process finalized

### Availability Status

- **Reserved** - Puppy has pending adoption request
- **Adopted** - Puppy adoption completed
- **Available** - Puppy available for adoption

## File Structure

```
├── admin-adoption-requests.js      # Frontend JavaScript
├── admin-adoption-requests.html    # HTML structure
├── backend/
│   ├── dottedSign.web.js          # DottedSign integration
│   └── adminFunctions.web.js      # Admin-specific backend functions
└── ADMIN_PAGE_README.md           # This documentation
```

## Backend Functions

### dottedSign.web.js
- `generateSigningLink(requestId)` - Creates DottedSign task and share link
- `checkTaskStatus(taskId)` - Checks DottedSign task status
- `getRequestTasks(requestId)` - Gets task information for a request
- `getTemplates()` - Gets available DottedSign templates

### adminFunctions.web.js
- `getAdoptionRequests()` - Gets all adoption requests with details
- `getTemplates()` - Gets DottedSign templates for dropdown
- `updateAdoptionRequestStatus(requestId, status, additionalData)` - Updates request status
- `updatePuppyAvailability(puppyId, availability)` - Updates puppy availability
- `addAdminNote(requestId, note, noteType)` - Adds admin notes to requests
- `getAdoptionRequestDetails(requestId)` - Gets detailed request information
- `rejectContractAndCreateNew(requestId, rejectionNote)` - Rejects contract and resets
- `getAdoptionStatistics()` - Gets statistics for dashboard

## Database Schema

### AdoptionRequests Collection
```javascript
{
  _id: "string",
  puppyId: "string",           // Reference to ActivePuppies
  memberId: "string",          // Reference to Members
  firstName: "string",
  lastName: "string",
  email: "string",
  phone: "string",
  depositAmount: "number",
  status: "string",            // evaluation, waiting_for_signature, waiting_contract_approval, waiting_for_final_payment, full_payment_done, completed
  availability: "string",      // Reserved, Adopted, Available
  taskId: "string",            // DottedSign task ID
  templateId: "string",        // DottedSign template ID
  templateName: "string",      // DottedSign template name
  signLink: "string",          // DottedSign share link
  rejectionNote: "string",     // Admin rejection note
  rejectedAt: "Date",
  rejectedBy: "string",
  adminNotes: "array",         // Array of admin notes
  statusUpdatedAt: "Date",
  shareLinkExpiresAt: "Date",
  lastUpdated: "Date",
  _createdDate: "Date",
  _updatedDate: "Date"
}
```

### Properties Collection (Available Puppies)
```javascript
{
  _id: "string",
  title: "string",             // Puppy name
  breed: "string",
  price: "number",
  image: "string",
  availability: "string",      // Available, Reserved, Adopted
  dateOfBirth: "string",
  gender: "string",
  color: "string",
  energy: "string",
  description: "string",
  gallery: "array",            // Image gallery
  _createdDate: "Date",
  _updatedDate: "Date"
}
```

## Setup Instructions

### 1. DottedSign Configuration
Ensure DottedSign credentials are set in Wix Secrets:
- `client_id` - DottedSign client ID
- `client_secret` - DottedSign client secret

### 2. Database Collections
The following collections are used:
- `AdoptionRequests` - For adoption request data
- `Properties` - For available puppy listings (existing collection)
- `Transactions` - For payment transaction records (existing collection)

### 3. Permissions
Ensure admin users have appropriate permissions:
- `Permissions.Admin` for admin functions
- `Permissions.SiteMember` for member functions

### 4. File Upload
Upload the files to your Wix site:
- Frontend files to the appropriate page
- Backend files to the `backend/` directory

## Status Workflow

### Complete Adoption Flow
1. **evaluation** - Initial request submitted
2. **waiting_for_signature** - Contract task created, waiting for client signature
3. **waiting_contract_approval** - Contract signed, waiting for admin approval
4. **waiting_for_final_payment** - Contract approved, waiting for final payment
5. **full_payment_done** - Final payment received, waiting for admin to finalize
6. **completed** - Adoption finalized, puppy handed over

### Button States by Status
- **evaluation**: Setup Contract Task
- **waiting_for_signature**: View Contract
- **waiting_contract_approval**: Approve Contract, Reject Contract
- **waiting_for_final_payment**: View Contract
- **full_payment_done**: Approve & Finalize
- **completed**: No actions needed
- **rejected**: Setup New Contract Task

## Usage Workflow

### 1. View Requests
- Admin accesses the page
- System loads all adoption requests
- Statistics are displayed at the top
- Requests are listed with basic information

### 2. Review Request
- Click "View Details" on any request
- Review puppy and applicant information
- Check current status and availability

### 3. Setup Contract
- Select appropriate template from dropdown
- Click "Setup Contract Task"
- System creates DottedSign task and generates share link
- Client receives signing link

### 4. Monitor Progress
- Check contract status using "View Contract"
- Monitor when client completes signing
- Status automatically updates to "waiting_contract_approval"

### 5. Approve Contract
- **Approve Contract**: Click to approve signed contract
- Status updates to "waiting_for_final_payment"
- Client can now make final payment

### 6. Monitor Payment
- Monitor when client completes final payment
- Status automatically updates to "full_payment_done"
- Admin can now finalize adoption

### 7. Finalize or Reject
- **Approve & Finalize**: Click to complete adoption and hand over puppy
- **Reject**: Click "Reject Contract" to send back for revision

## Error Handling

The system includes comprehensive error handling:
- Network errors during API calls
- Invalid data validation
- DottedSign API errors
- Database operation failures

All errors are logged and displayed to the user with appropriate messages.

## Security Features

- Admin-only access to sensitive functions
- Backend validation of all operations
- Secure handling of DottedSign credentials
- Proper error handling without exposing sensitive data

## Customization

### Styling
The HTML includes comprehensive CSS styling that can be customized:
- Color schemes
- Layout adjustments
- Responsive design modifications

### Functionality
Additional features can be added:
- Email notifications
- Advanced filtering
- Export functionality
- Audit logging

## Troubleshooting

### Common Issues

1. **Templates not loading**
   - Check DottedSign credentials
   - Verify API endpoints
   - Check network connectivity

2. **Contract creation fails**
   - Verify request data is complete
   - Check DottedSign API status
   - Review error logs

3. **Status not updating**
   - Check database permissions
   - Verify collection structure
   - Review backend function logs

### Debug Mode
Enable console logging for debugging:
- All API calls are logged
- Error details are displayed
- Status changes are tracked

## Support

For technical support or questions about the admin page functionality, refer to:
- Wix documentation for platform-specific issues
- DottedSign API documentation for contract-related issues
- Backend function logs for debugging 
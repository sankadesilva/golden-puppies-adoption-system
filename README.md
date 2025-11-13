# Golden Puppies - DottedSign Integration

This project integrates DottedSign electronic signature functionality with a Wix-based puppy adoption platform. The integration allows users to sign adoption contracts electronically through DottedSign's secure signing platform.

## 📋 Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Setup Instructions](#setup-instructions)
- [API Endpoints](#api-endpoints)
- [Usage Examples](#usage-examples)
- [Database Schema](#database-schema)
- [Configuration](#configuration)
- [Troubleshooting](#troubleshooting)
- [Future Enhancements](#future-enhancements)

## 🎯 Overview

The DottedSign integration provides:
- **Electronic Contract Signing** - Users can sign adoption contracts digitally
- **Template-Based Workflow** - Uses pre-configured DottedSign templates
- **Smart Link Management** - Automatically handles link expiration and renewal
- **CRM Integration** - Syncs with Wix CRM for contact management
- **Audit Trail** - Tracks all signing activities

## 🏗️ Architecture

```
Wix Frontend → Wix Backend → DottedSign API → DottedSign Platform
     ↓              ↓              ↓              ↓
User Interface → generateSigningLink() → OAuth → Template/Task Creation
```

### Key Components:

1. **Backend Web Module** (`backend/dottedSign.web.js`)
   - Main integration logic
   - OAuth authentication
   - Task and template management
   - Share link generation

2. **Wix Secrets Backend**
   - Stores DottedSign API credentials securely
   - `client_id` and `client_secret`

3. **Wix Data Collections**
   - `AdoptionRequests` - Stores adoption requests and signing info
   - `Contacts` - CRM contact management

## ⚙️ Setup Instructions

### 1. DottedSign Account Setup

1. **Create DottedSign Account**
   - Sign up at [DottedSign](https://dottedsign.com)
   - Choose appropriate plan (Pro, Business, or Enterprise)

2. **Create API Credentials**
   - Go to Developer Console
   - Create new application
   - Note down `client_id` and `client_secret`

3. **Create Templates**
   - Upload your contract document
   - Configure signature fields, text fields, etc.
   - Name template: "Puppy Bill of Sale" (or update code to match your template name)

### 2. Wix Setup

1. **Install Required Apps**
   - Wix Secrets Backend
   - Wix CRM Backend
   - Wix Data Backend

2. **Configure Secrets**
   ```js
   // In Wix Secrets Backend
   client_id: "your_dottedsign_client_id"
   client_secret: "your_dottedsign_client_secret"
   ```

3. **Create Data Collections**

   **AdoptionRequests Collection:**
   ```
   - _id (Auto-generated)
   - memberId (Reference)
   - firstName (Text)
   - lastName (Text)
   - email (Text)
   - contract (File)
   - taskId (Text) - DottedSign task ID
   - templateId (Number) - DottedSign template ID
   - templateName (Text) - Template name
   - signLink (URL) - Signing link
   - shareLinkExpiresAt (Date) - Link expiration
   - lastUpdated (Date) - Last update timestamp
   ```

4. **Upload Backend Code**
   - Copy `backend/dottedSign.web.js` to your Wix project
   - Deploy the web module

## 🔌 API Endpoints

### Main Function: `generateSigningLink`

**Purpose:** Generate or refresh electronic signing links for adoption contracts

**Parameters:**
- `requestId` (string) - Adoption request ID

**Returns:**
```js
{
  success: true,
  shareLink: "https://sandbox.dottedsign.com/task?code=...",
  taskId: "451",
  templateId: 30,
  templateName: "Puppy Bill of Sale Fillable",
  message: "Signing link generated successfully",
  isNewTask: true,
  expiresAt: "2024-01-20T10:30:00.000Z"
}
```

### Helper Functions

#### `checkTaskStatus(taskId)`
Check the status of a signing task

#### `getRequestTasks(requestId)`
Get all task information for a specific request

## 💡 Usage Examples

### Frontend Integration

```js
// Generate signing link
import { generateSigningLink } from 'backend/dottedSign.web.js';

async function handleSigningRequest(requestId) {
  try {
    const result = await generateSigningLink(requestId);
    
    if (result.success) {
      // Open signing link in new window
      window.open(result.shareLink, '_blank');
      
      // Update UI
      showMessage(result.message);
    } else {
      showError(result.error);
    }
  } catch (error) {
    console.error('Signing error:', error);
  }
}
```

### Check Task Status

```js
import { checkTaskStatus } from 'backend/dottedSign.web.js';

async function checkSigningStatus(taskId) {
  const status = await checkTaskStatus(taskId);
  
  switch (status) {
    case 'completed':
      showMessage('Contract signed successfully!');
      break;
    case 'pending':
      showMessage('Waiting for signature...');
      break;
    case 'expired':
      showMessage('Signing link expired. Please request a new one.');
      break;
    default:
      showMessage('Unknown status');
  }
}
```

## 🗄️ Database Schema

### AdoptionRequests Collection

| Field | Type | Description |
|-------|------|-------------|
| `_id` | Auto | Unique identifier |
| `memberId` | Reference | Wix member ID |
| `firstName` | Text | Adopter's first name |
| `lastName` | Text | Adopter's last name |
| `email` | Text | Adopter's email |
| `contract` | File | Contract document |
| `taskId` | Text | DottedSign task ID |
| `templateId` | Number | DottedSign template ID |
| `templateName` | Text | Template name |
| `signLink` | URL | Current signing link |
| `shareLinkExpiresAt` | Date | Link expiration timestamp |
| `lastUpdated` | Date | Last update timestamp |

## ⚙️ Configuration

### Environment Variables

```js
// Sandbox URLs (for testing)
OAUTH_URL = 'https://api.sandbox.dottedsign.com/v1/oauth/token'
TEMPLATES_LIST_URL = 'https://api.sandbox.dottedsign.com/v1/templates/list'
QUICK_CREATE_TASK_URL = 'https://api.sandbox.dottedsign.com/v1/sign_tasks/quick_create'
SHARE_LINK_URL = 'https://api.sandbox.dottedsign.com/v1/sign_tasks/share_link'

// Production URLs (when ready)
// OAUTH_URL = 'https://api.dottedsign.com/v1/oauth/token'
// TEMPLATES_LIST_URL = 'https://api.dottedsign.com/v1/templates/list'
// QUICK_CREATE_TASK_URL = 'https://api.dottedsign.com/v1/sign_tasks/quick_create'
// SHARE_LINK_URL = 'https://api.dottedsign.com/v1/sign_tasks/share_link'
```

### Template Configuration

- **Template Name:** "Puppy Bill of Sale" (configurable in code)
- **Field Types:** signature, textfield, datefield
- **Expiration:** 48 hours (172800 seconds)
- **Redirect URL:** `https://www.goldenpuppies.com/account/adoption-details`

## 🔧 Troubleshooting

### Common Issues

#### 1. "DottedSign credentials not configured"
**Solution:** Ensure secrets are properly set in Wix Secrets Backend

#### 2. "No templates found"
**Solution:** Create templates in DottedSign dashboard first

#### 3. "Share link expired"
**Solution:** Function automatically handles this, but check if JWT parsing is working

#### 4. "Invalid verify params"
**Solution:** Usually resolved by using quick_create API instead of regular create

### Debug Logging

The code includes comprehensive logging. Check Wix Dev Center console for:
- OAuth authentication status
- Template selection process
- Task creation details
- Share link generation

### Error Codes

| Error Code | Description | Solution |
|------------|-------------|----------|
| 400428 | Invalid verify params | Use quick_create API |
| 400417 | No field_settings | Use template-based approach |
| 400999 | Missing task_ids | Check API endpoint format |

## 🚀 Future Enhancements

### Planned Features

1. **Email Notifications**
   - Send signing links via email
   - Notify when contracts are signed

2. **Advanced Analytics**
   - Track signing completion rates
   - Monitor link usage patterns

3. **Bulk Operations**
   - Generate multiple signing links
   - Batch template creation

4. **Webhook Integration**
   - Real-time status updates
   - Automatic database updates

### Code Improvements

```js
// Future enhancement: Email notifications
async function sendSigningNotification(email, shareLink, signerName) {
  // Integrate with email service
}

// Future enhancement: Webhook handling
export const handleDottedSignWebhook = webMethod(
  Permissions.Anyone,
  async (webhookData) => {
    // Handle real-time updates from DottedSign
  }
);
```

## 📞 Support

### DottedSign Resources
- [API Documentation](https://developer.dottedsign.com/)
- [Support Portal](https://support.dottedsign.com/)

### Wix Resources
- [Wix Velo Documentation](https://www.wix.com/velo)
- [Wix Dev Center](https://dev.wix.com/)

### Project Contact
For questions about this integration, refer to the project documentation or contact the development team.

---

**Last Updated:** January 2024  
**Version:** 1.0.0  
**Status:** Production Ready 
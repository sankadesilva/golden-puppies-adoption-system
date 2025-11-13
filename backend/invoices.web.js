import { Permissions, webMethod } from 'wix-web-module';
import { invoices } from 'wix-billing-backend';
import wixData from 'wix-data';

/**
 * Retrieves the preview URL for an invoice given its title.
 * This function is exposed as a web method and can be called from frontend code.
 * @param {string} invoiceTitle The title of the invoice to find.
 * @returns {Promise<string|null>} A Promise that resolves to the invoice preview URL or null if not found.
 */
export const getInvoicePreviewUrlByTitle = webMethod(Permissions.Anyone, async (invoiceTitle) => {
  try {
    // Query the "Billing/Invoices" collection
    // The 'title' field cannot be filtered directly, so we fetch all and then filter in code.
    const returnedInvoices = await wixData.query('Billing/Invoices').find(); // https://www.wix.com/velo/reference/wix-data/query

    // Find the invoice by title
    const targetInvoice = returnedInvoices.items.find(invoice => invoice.title === invoiceTitle);

    if (targetInvoice) {
      const idAndVersion = {
        id: targetInvoice._id,
        version: targetInvoice.version
      };

      const options = {
        suppressAuth: true // Set to true to allow customers to generate the link
      };

      // Create the invoice preview URL
      const previewUrl = await invoices.createInvoicePreviewUrl(idAndVersion, options); // https://dev.wix.com/docs/velo/apis/wix-billing-backend/invoices/create-invoice-preview-url
      return previewUrl;
    } else {
      console.log(`Invoice with title "${invoiceTitle}" not found.`);
      return null;
    }
  } catch (error) {
    console.error("Error retrieving invoice preview URL:", error);
    throw new Error("Failed to retrieve invoice preview URL.");
  }
});

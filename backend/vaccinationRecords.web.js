import { webMethod, Permissions } from 'wix-web-module';
import wixData from 'wix-data';

/**
 * Get vaccination records for an adoption request
 */
export const getVaccinationRecords = webMethod(
    Permissions.SiteMember,
    async (requestId) => {
        try {
            const request = await wixData.get('AdoptionRequests', requestId);
            if (!request) {
                throw new Error('Adoption request not found');
            }

            // Get vaccination records (assuming field name is vaccinationRecords)
            // If field doesn't exist yet, return empty array
            const vaccinationRecords = request.vaccinationRecords || [];

            return {
                success: true,
                records: vaccinationRecords
            };
        } catch (error) {
            console.error('Error getting vaccination records:', error);
            return {
                success: false,
                error: error.message,
                records: []
            };
        }
    }
);

/**
 * Upload a vaccination record file to the adoption request
 */
export const uploadVaccinationRecord = webMethod(
    Permissions.SiteMember,
    async (requestId, fileUrl) => {
        try {
            if (!requestId || !fileUrl) {
                throw new Error('Request ID and file URL are required');
            }

            // Validate file URL is provided
            if (!fileUrl || typeof fileUrl !== 'string') {
                throw new Error('Valid file URL is required');
            }

            // Allow only image file URLs
            const lowerUrl = fileUrl.toLowerCase();
            const isImage = (
                lowerUrl.endsWith('.jpg') ||
                lowerUrl.endsWith('.jpeg') ||
                lowerUrl.endsWith('.png') ||
                lowerUrl.endsWith('.gif') ||
                lowerUrl.endsWith('.webp')
            );
            if (!isImage) {
                throw new Error('Only image files are allowed (jpg, jpeg, png, gif, webp).');
            }

            // Get existing request to preserve all fields
            const existingRequest = await wixData.get('AdoptionRequests', requestId);
            if (!existingRequest) {
                throw new Error('Adoption request not found');
            }

            // Initialize vaccinationRecords array if it doesn't exist
            const vaccinationRecords = existingRequest.vaccinationRecords || [];

            // Create the new image object in gallery format
            const newImage = {
                type: "Image",
                src: fileUrl,
                title: "Vaccination Record"
            };

            // Add the new image to the existing gallery field array
            vaccinationRecords.push(newImage);

            // Update the request with the new vaccination records
            const updatedRequest = {
                ...existingRequest,
                vaccinationRecords: vaccinationRecords,
                _updatedDate: new Date()
            };

            await wixData.update('AdoptionRequests', updatedRequest);

            return {
                success: true,
                message: 'Vaccination record uploaded successfully',
                records: vaccinationRecords
            };
        } catch (error) {
            console.error('Error uploading vaccination record:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }
);


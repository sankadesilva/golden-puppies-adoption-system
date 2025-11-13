    import { lightbox } from 'wix-window-frontend';
    import wixData from 'wix-data';
    import { uploadVaccinationRecord, getVaccinationRecords } from 'backend/vaccinationRecords.web.js';

    let requestId;
    let vaccinationRecords = [];

    $w.onReady(async () => {
        const context = lightbox.getContext();
        requestId = context?.requestId;

    if (!requestId) {
        $w('#statusMessage').text = 'Missing adoption request information.';
        $w('#statusMessage').show();
        const fileUpload = $w('#fileUpload');
        if (fileUpload) fileUpload.disable();
        return;
    }

        // Load existing vaccination records
        await loadVaccinationRecords();

        // Wire up file upload component
        const fileUpload = $w('#fileUpload');
        if (fileUpload) {
            fileUpload.onChange(() => {
                if (fileUpload.value.length > 0) {
                    console.log("Uploading file...");
                    fileUpload.uploadFiles()
                        .then((uploadedFiles) => {
                            console.log("Upload successful");
                            if (uploadedFiles && uploadedFiles.length > 0) {
                                // Get file URLs from uploaded files
                                const imageUrls = uploadedFiles.map(file => file.fileUrl).filter(Boolean);
                                handleFileUpload(imageUrls);
                            }
                        })
                        .catch((uploadError) => {
                            console.log("File upload error: " + uploadError.errorCode);
                            console.log(uploadError.errorDescription);
                            $w('#statusMessage').text = 'Upload failed: ' + (uploadError.errorDescription || 'Unknown error');
                            $w('#statusMessage').show();
                        });
                }
            });
        }
    });

    /**
     * Load and display vaccination records from the adoption request
     */
    async function loadVaccinationRecords() {
        try {
            $w('#statusMessage').hide();
            
            const result = await getVaccinationRecords(requestId);
            
            if (result.success) {
                vaccinationRecords = result.records || [];
                
                if (vaccinationRecords.length === 0) {
                    $w('#emptyState').show();
                    $w('#gallery').hide();
                } else {
                    $w('#emptyState').hide();
                    $w('#gallery').show();
                    // Set gallery items
                    $w('#gallery').items = vaccinationRecords;
                }
            } else {
                throw new Error(result.error || 'Failed to load vaccination records');
            }
        } catch (error) {
            console.error('Error loading vaccination records:', error);
            $w('#statusMessage').text = 'Failed to load vaccination records. Please try again.';
            $w('#statusMessage').show();
        }
    }

    /**
     * Handle file upload from file upload component
     * @param {Array<String>} fileUrls - Array of file URLs from the upload component
     */
    async function handleFileUpload(fileUrls) {
        try {
            if (!fileUrls || fileUrls.length === 0) {
                return;
            }

            $w('#statusMessage').hide();
            const fileUpload = $w('#fileUpload');
            
            if (fileUpload) {
                fileUpload.disable();
            }

            // Process each file URL
            let successCount = 0;
            let errorCount = 0;
            
            for (const fileUrl of fileUrls) {
                try {
                    // Save the file URL to the adoption request
                    const saveResult = await uploadVaccinationRecord(requestId, fileUrl);

                    if (saveResult.success) {
                        successCount++;
                    } else {
                        errorCount++;
                        console.error('Failed to save file:', saveResult.error);
                    }
                } catch (fileError) {
                    errorCount++;
                    console.error('Error saving file:', fileError);
                }
            }

            // Refresh the gallery after uploads
            await loadVaccinationRecords();

            // Show appropriate message
            if (successCount > 0 && errorCount === 0) {
                $w('#statusMessage').text = `${successCount} file(s) uploaded successfully!`;
                $w('#statusMessage').show();
                
                // Hide message after 3 seconds
                setTimeout(() => {
                    $w('#statusMessage').hide();
                }, 3000);
            } else if (successCount > 0 && errorCount > 0) {
                $w('#statusMessage').text = `${successCount} file(s) uploaded, ${errorCount} failed`;
                $w('#statusMessage').show();
            } else {
                $w('#statusMessage').text = 'Upload failed. Please try again.';
                $w('#statusMessage').show();
            }
        } catch (error) {
            console.error('Error in file upload handler:', error);
            $w('#statusMessage').text = 'Upload failed: ' + error.message;
            $w('#statusMessage').show();
        } finally {
            const fileUpload = $w('#fileUpload');
            
            if (fileUpload) {
                fileUpload.enable();
            }
        }
    }

    // Note: The upload component is configured to accept only images.


import { webMethod, Permissions } from 'wix-web-module';
import wixData from 'wix-data';

export const getCollectionFields = webMethod(
    Permissions.Admin,
    async (collectionName) => {
        try {
            const sampleItem = await wixData.query(collectionName)
                .limit(1)
                .find();
            
            if (sampleItem.items.length === 0) {
                return {
                    success: false,
                    error: `No items found in ${collectionName}`
                };
            }
            
            const fields = Object.keys(sampleItem.items[0]);
            
            return {
                success: true,
                collectionName: collectionName,
                fields: fields,
                sampleItem: sampleItem.items[0]
            };
            
        } catch (error) {
            return {
                success: false,
                error: error.message
            };
        }
    }
); 
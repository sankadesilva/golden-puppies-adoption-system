import wixData from 'wix-data';

// Function to get all field IDs from a collection
async function getCollectionFields(collectionName) {
    try {
        // Get a sample item from the collection
        const sampleItem = await wixData.query(collectionName)
            .limit(1)
            .find();
        
        if (sampleItem.items.length === 0) {
            console.log(`No items found in ${collectionName}`);
            return [];
        }
        
        // Get all field names from the first item
        const fields = Object.keys(sampleItem.items[0]);
        
        console.log(`\n📋 ${collectionName} Collection Fields:`);
        fields.forEach((field, index) => {
            console.log(`${index + 1}. ${field}`);
        });
        
        return fields;
        
    } catch (error) {
        console.error(`Error getting fields from ${collectionName}:`, error);
        return [];
    }
}

// Get fields from both collections
async function getAllCollectionFields() {
    console.log('🔍 Getting collection field IDs...\n');
    
    await getCollectionFields('AdoptionRequests');
    await getCollectionFields('ActivePuppies');
}

// Run the function
getAllCollectionFields(); 
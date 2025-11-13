// Quick way to check collection fields - add this to any page
import wixData from 'wix-data';

// Quick check for AdoptionRequests
wixData.query('AdoptionRequests').limit(1).find()
    .then(result => {
        if (result.items.length > 0) {
            console.log('AdoptionRequests fields:', Object.keys(result.items[0]));
        }
    });

// Quick check for ActivePuppies  
wixData.query('ActivePuppies').limit(1).find()
    .then(result => {
        if (result.items.length > 0) {
            console.log('ActivePuppies fields:', Object.keys(result.items[0]));
        }
    }); 
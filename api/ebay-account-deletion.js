// eBay "Marketplace Account Deletion" endpoint, required for production API keys.
// Register https://adrafteo.com/api/ebay-account-deletion in the eBay developer portal.
import { readWatchConfig } from '../watch/config.js'
import { handleEbayAccountDeletion } from '../watch/http.js'

export default {
  fetch(request) {
    return handleEbayAccountDeletion(request, { config: readWatchConfig() })
  },
}

# Weekly deliveries PDF (Seller)

## POST `/seller/deliveries/weekly-pdf`

Generates a downloadable PDF for the **current week (Sunday → Saturday, UTC)**.

The PDF contains:
- Customer code, name, local name
- 7 columns for the week (Sun..Sat) showing `JarIn/JarOut` per day
- Latest customer balance

### Body
| Name | Type | Required | Notes |
| --- | --- | --- | --- |
| `deliveryDayAndAreaId` | uuid | yes | Generates the report for a single area (customers are filtered by this id) |

### Response
- `200 OK`
- `Content-Type: application/pdf`
- `Content-Disposition: attachment; filename="weekly-deliveries-DD-MM-YYYY-to-DD-MM-YYYY.pdf"`

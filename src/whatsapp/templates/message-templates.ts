/**
 * WhatsApp Message Templates
 * Pre-defined message formats for business events
 */

export interface DeliveryNotificationData {
  customerName: string;
  deliveryDate: string;
  jarCount: number;
  businessName: string;
}

export interface InvoiceNotificationData {
  customerName: string;
  month: string;
  amount: string;
  dueDate: string;
  invoiceLink?: string;
  businessName: string;
}

export interface SaleNotificationData {
  customerName: string;
  productName: string;
  quantity: number;
  amount: string;
  businessName: string;
}

export interface PaymentReceiptData {
  customerName: string;
  amount: string;
  receiptNumber: string;
  businessName: string;
}

export class MessageTemplates {
  /**
   * Format delivery notification message
   */
  static deliveryNotification(data: DeliveryNotificationData): string {
    return `Hi ${data.customerName},

Your water delivery is scheduled for ${data.deliveryDate}.
Quantity: ${data.jarCount} jar${data.jarCount !== 1 ? 's' : ''}

- ${data.businessName}`;
  }

  /**
   * Format invoice notification message
   */
  static invoiceNotification(data: InvoiceNotificationData): string {
    const linkLine = data.invoiceLink ? `\nView: ${data.invoiceLink}` : '';

    return `Hi ${data.customerName},

Your invoice for ${data.month} is ready.
Amount: ₹${data.amount}
Due Date: ${data.dueDate}${linkLine}

- ${data.businessName}`;
  }

  /**
   * Format sale/order notification message
   */
  static saleNotification(data: SaleNotificationData): string {
    return `Hi ${data.customerName},

Order Confirmed!
${data.productName} x ${data.quantity}
Amount: ₹${data.amount}

Thank you for your purchase!

- ${data.businessName}`;
  }

  /**
   * Format payment receipt message
   */
  static paymentReceipt(data: PaymentReceiptData): string {
    return `Thank you ${data.customerName}!

Payment received: ₹${data.amount}
Receipt: ${data.receiptNumber}

- ${data.businessName}`;
  }

  /**
   * Format date for display in messages
   * Converts ISO date to human-readable format
   */
  static formatDate(date: Date | string): string {
    const d = typeof date === 'string' ? new Date(date) : date;

    const options: Intl.DateTimeFormatOptions = {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    };

    return d.toLocaleDateString('en-IN', options);
  }

  /**
   * Format month for display (e.g., "2026-05" -> "May 2026")
   */
  static formatMonth(month: string): string {
    const [year, monthNum] = month.split('-');
    const date = new Date(parseInt(year), parseInt(monthNum) - 1);

    const options: Intl.DateTimeFormatOptions = {
      month: 'long',
      year: 'numeric',
    };

    return date.toLocaleDateString('en-IN', options);
  }

  /**
   * Format amount with currency symbol
   */
  static formatAmount(amount: number | string): string {
    const num = typeof amount === 'string' ? parseFloat(amount) : amount;
    return num.toFixed(2);
  }
}

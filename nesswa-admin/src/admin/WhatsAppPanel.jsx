import { useState } from 'react';
import { TEMPLATES, fillTemplate, messageTemplates, orderValues } from '../data/messages';
import { chatLink } from '../services/whatsapp';
import { ChatIcon } from './AdminIcons';
import styles from './admin.module.css';

// Picks a template, shows it filled in for this order, and opens WhatsApp with that text ready to
// send. Nothing is sent from here — the admin taps send in WhatsApp. Wording is edited at
// /admin/settings.
const FOR_ORDERS = TEMPLATES;

// The message that matches where the order is now.
const FOR_STATUS = { Shipped: 'shipped', Delivered: 'delivered' };

export default function WhatsAppPanel({ order, settings }) {
  const [picked, setPicked] = useState(FOR_STATUS[order.status] ?? FOR_ORDERS[0].key);

  const templates = messageTemplates(settings);
  const size = order.exchange?.items?.[0]?.toSize ?? '';
  const message = fillTemplate(templates[picked], orderValues(order, settings, { size }));

  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}><h3>Send update on WhatsApp</h3></div>
      <div className={styles.panelBody} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className={styles.chipRow}>
          {FOR_ORDERS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`${styles.reasonChip} ${picked === t.key ? styles.reasonChipOn : ''}`}
              onClick={() => setPicked(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <p className={styles.waPreview}>{message}</p>
        <p className={styles.cardSub}>Preview · filled from the “{FOR_ORDERS.find((t) => t.key === picked).label}” template</p>

        <a className={styles.waBtn} href={chatLink(message, order.mobile)} target="_blank" rel="noopener noreferrer">
          <ChatIcon width={16} height={16} />Open WhatsApp
        </a>

        <p className={styles.cardSub}>
          Opens WhatsApp with this message ready. You tap send. Edit the wording in Settings → WhatsApp messages.
        </p>
      </div>
    </div>
  );
}

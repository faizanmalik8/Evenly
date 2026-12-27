import { describe, expect, it } from 'vitest';
import { whatsappLink } from '@/lib/whatsapp';
import { billMessage, reminderMessage, totalReminderMessage } from './whatsapp';

const meezan = { title: 'Meezan', account_holder: 'Ali Khan', account_number: 'PK36MEZN0001' };

describe('whatsappLink', () => {
  it('opens the person’s chat when the number is a Pakistani mobile', () => {
    expect(whatsappLink('Hi & bye', '+923001234567')).toBe(
      'https://wa.me/923001234567?text=Hi%20%26%20bye',
    );
  });
  it('lets the user pick a chat otherwise', () => {
    expect(whatsappLink('x', null)).toBe('https://wa.me/?text=x');
    expect(whatsappLink('x', '+15551234567')).toBe('https://wa.me/?text=x');
  });
});

describe('reminderMessage', () => {
  it('has the amount, group and account', () => {
    expect(
      reminderMessage({ toName: 'Sara', amount: 1600, groupName: 'Murree Trip', account: meezan }),
    ).toBe(
      'Hi Sara, a reminder from Evenly: you owe me Rs 1,600 in Murree Trip.\n' +
        'You can pay to: Meezan · Ali Khan · PK36MEZN0001\n' +
        'After paying, tap "I paid" in Evenly so I can confirm. Thanks!',
    );
  });
  it('works without a saved account', () => {
    expect(
      reminderMessage({ toName: 'Sara', amount: 5, groupName: 'G', account: null }),
    ).not.toMatch(/pay to/);
  });
});

describe('billMessage', () => {
  it('lists each person’s amount and the funders’ accounts', () => {
    const text = billMessage({
      title: 'Dinner',
      total: 3000,
      groupName: 'Murree Trip',
      date: '12 Dec 2026',
      debts: [
        { debtor: 'Sara', creditor: 'Ali', amount: 1000 },
        { debtor: 'Zaid', creditor: 'Ali', amount: 1000 },
      ],
      accounts: [
        { name: 'Ali', account: meezan },
        { name: 'Bilal', account: null },
      ],
    });
    expect(text).toBe(
      'Dinner: Rs 3,000 (Murree Trip, 12 Dec 2026)\n\nWho owes whom:\n' +
        'Sara owes Ali Rs 1,000\nZaid owes Ali Rs 1,000\n\n' +
        'Pay Ali: Meezan · Ali Khan · PK36MEZN0001\n\nAfter paying, tap "I paid" in Evenly.',
    );
  });
});

describe('totalReminderMessage', () => {
  it('includes the final total, group breakdown, subtracted amount and default account', () => {
    const text = totalReminderMessage({
      toName: 'Bilal',
      finalAmount: 300,
      subtracted: 200,
      lines: [
        { groupName: 'Dinner', direction: 'owed', amount: 500 },
        { groupName: 'Murree', direction: 'owe', amount: 200 },
      ],
      account: meezan,
    });
    expect(text).toBe(
      'Hi Bilal, a reminder from Evenly: in total, you owe me Rs 300.\n\n' +
        'Breakdown:\n' +
        '• Dinner: you owe me Rs 500\n' +
        '• Murree: I owe you Rs 200\n' +
        'Subtracted: Rs 200\n\n' +
        'You can pay to: Meezan · Ali Khan · PK36MEZN0001\n\n' +
        'After paying, tap "I paid" in Evenly so I can confirm. Thanks!',
    );
  });
});

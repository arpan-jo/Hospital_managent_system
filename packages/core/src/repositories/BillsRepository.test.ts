import apiRequest from '../network/apiRequest';
import { ENDPOINTS } from '../network/endpoints';
import { BillsRepository, PortalBill, toPortalBill, totalDueOf } from './BillsRepository';

jest.mock('../network/apiRequest', () => ({ __esModule: true, default: jest.fn() }));

const request = apiRequest as jest.MockedFunction<typeof apiRequest>;

const rawBill = {
  billId: 812,
  billCode: 'OPD-2026-0812',
  publicId: 'b6d1',
  billType: 'OPD',
  billDate: '2026-11-07T00:00:00',
  createdAt: '2026-11-07T10:12:00',
  subtotal: 1500,
  totalDiscount: 150,
  billTotal: 1350,
  paidAmount: 1000,
  dueAmount: 350,
  paymentStatus: 'Partial',
  isCancelled: false,
  isRefunded: false,
  doctorName: 'Dr. Nabid Alam',
  patientRegistrationId: 2367,
  patientName: 'Al Amin',
  patientCode: 'P-2367',
  items: [
    { billRowId: 1, itemName: 'CBC', quantity: 1, price: 500, discount: 50, total: 450, isCancelled: false },
    { billRowId: 2, itemName: 'X-Ray Chest', quantity: 1, price: 1000, discount: 100, total: 900, isCancelled: true },
  ],
  payments: [{ paymentId: 9, amount: 1000, method: 'Cash', reference: null, paidAt: '2026-11-07T10:15:00' }],
};

describe('BillsRepository.getBills', () => {
  beforeEach(() => request.mockReset());

  it('reads every bill with its items and payments', async () => {
    request.mockResolvedValueOnce([rawBill]);

    const bills = await BillsRepository.getBills();

    expect(request).toHaveBeenCalledWith(expect.objectContaining({ url: ENDPOINTS.portalBills, method: 'GET' }));
    expect(bills).toEqual([
      {
        billId: 812,
        billCode: 'OPD-2026-0812',
        publicId: 'b6d1',
        billType: 'OPD',
        billDate: '2026-11-07',
        createdAt: '2026-11-07T10:12:00',
        subtotal: 1500,
        totalDiscount: 150,
        billTotal: 1350,
        paidAmount: 1000,
        dueAmount: 350,
        paymentStatus: 'partial',
        isCancelled: false,
        isRefunded: false,
        doctorName: 'Dr. Nabid Alam',
        patientRegistrationId: 2367,
        patientName: 'Al Amin',
        patientCode: 'P-2367',
        items: [
          { billRowId: 1, itemName: 'CBC', quantity: 1, price: 500, discount: 50, total: 450, isCancelled: false },
          {
            billRowId: 2,
            itemName: 'X-Ray Chest',
            quantity: 1,
            price: 1000,
            discount: 100,
            total: 900,
            isCancelled: true,
          },
        ],
        payments: [{ paymentId: 9, amount: 1000, method: 'Cash', reference: '', paidAt: '2026-11-07T10:15:00' }],
      },
    ]);
  });

  it('survives missing lists and nulls', async () => {
    request.mockResolvedValueOnce([{ billId: 5, billCode: null, items: null, payments: undefined, dueAmount: null }]);

    const [bill] = await BillsRepository.getBills();

    expect(bill.billCode).toBe('');
    expect(bill.publicId).toBe('');
    expect(bill.items).toEqual([]);
    expect(bill.payments).toEqual([]);
    expect(bill.dueAmount).toBe(0);
    expect(bill.paymentStatus).toBe('');
  });

  it('drops rows without a bill id', async () => {
    request.mockResolvedValueOnce([{ billId: 0 }, null, { billId: 3 }]);

    await expect(BillsRepository.getBills()).resolves.toHaveLength(1);
  });

  it('treats a non-list answer as a failure', async () => {
    request.mockResolvedValueOnce({ message: 'nope' });

    await expect(BillsRepository.getBills()).rejects.toThrow('Unexpected bills response');
  });
});

describe('totalDueOf', () => {
  const bill = (dueAmount: number, isCancelled = false): PortalBill =>
    ({ ...toPortalBill({ billId: 1 }), dueAmount, isCancelled });

  it('adds up what is owed, as the portal does', () => {
    expect(totalDueOf([bill(350), bill(0), bill(120.5)])).toBe(470.5);
  });

  it('leaves out cancelled bills', () => {
    expect(totalDueOf([bill(350), bill(900, true)])).toBe(350);
  });

  it('is 0 for nothing', () => {
    expect(totalDueOf([])).toBe(0);
    expect(totalDueOf(null)).toBe(0);
    expect(totalDueOf(undefined)).toBe(0);
  });
});

describe('the invoice', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is fetched by public id with the phone zone in minutes east, as the portal builds it', () => {
    // Dhaka: getTimezoneOffset() is -360, the portal sends tz=360.
    jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-360);
    const id = '3f2b9c1e-0a4d-4e8b-9c3a-7d1e2f3a4b5c';
    expect(BillsRepository.getInvoicePdfUrl(id)).toMatch(
      new RegExp(`/hms/public/bills/${id}/invoice/pdf\\?tz=360$`),
    );
    expect(BillsRepository.getInvoicePdfUrl(id, true)).toMatch(/\/invoice\/pdf\?tz=360&download=true$/);
  });

  it('keeps an odd id inside its path segment', () => {
    expect(BillsRepository.getInvoicePdfUrl('a/b c')).toContain('/hms/public/bills/a%2Fb%20c/invoice/pdf?');
  });

  it('is saved under the name the backend gives it', () => {
    expect(BillsRepository.getInvoiceFileName({ patientCode: 'P-2367', billCode: 'BILL-2611-0084', billId: 84 })).toBe(
      'CashMemo_P-2367_BILL-2611-0084.pdf',
    );
    // No code yet: the bill id, as the backend falls back.
    expect(BillsRepository.getInvoiceFileName({ patientCode: 'P-2367', billCode: '', billId: 84 })).toBe(
      'CashMemo_P-2367_84.pdf',
    );
    expect(BillsRepository.getInvoiceFileName({ patientCode: '', billCode: 'OPD 12/3', billId: 1 })).toBe(
      'CashMemo_OPD_12_3.pdf',
    );
  });
});

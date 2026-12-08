import { notificationTarget, toNotificationTimestamp } from './notifications';

describe('toNotificationTimestamp', () => {
  it('reads an offset-less stamp as Bangladesh time', () => {
    // As devmgm sent it on 2026-11-03: 12:06 in Dhaka, which is 06:06 UTC.
    const stamp = toNotificationTimestamp('2026-10-28T12:06:01.1263996');
    expect(stamp).toBe('2026-10-28T12:06:01.126+06:00');
    expect(new Date(stamp).toISOString()).toBe('2026-10-28T06:06:01.126Z');
  });

  it('keeps a stamp that already names its zone', () => {
    expect(toNotificationTimestamp('2026-10-28T06:06:01.1263996Z')).toBe('2026-10-28T06:06:01.126Z');
    expect(toNotificationTimestamp('2026-10-28T12:06:01+06:00')).toBe('2026-10-28T12:06:01+06:00');
    expect(new Date(toNotificationTimestamp('2026-10-28T06:06:01Z')).toISOString()).toBe(
      '2026-10-28T06:06:01.000Z',
    );
  });

  it('leaves a bare date and an empty value alone', () => {
    expect(toNotificationTimestamp('2026-10-28')).toBe('2026-10-28');
    expect(toNotificationTimestamp('')).toBe('');
    expect(toNotificationTimestamp(null)).toBe('');
    expect(toNotificationTimestamp(undefined)).toBe('');
  });
});

describe('notificationTarget', () => {
  it("opens a doctor's reply in its own conversation", () => {
    // PortalMessageController.DoctorReply links the patient's notice this way.
    expect(notificationTarget('/messages?doctor=23248&patient=2313')).toEqual({
      screen: 'messageThread',
      doctorEmployeeId: 23248,
      patientRegistrationId: 2313,
    });
    expect(notificationTarget('/messages?patient=2313&doctor=23248#x')).toEqual({
      screen: 'messageThread',
      doctorEmployeeId: 23248,
      patientRegistrationId: 2313,
    });
  });

  // HOME-COLLECTION-OFF (2026-12-08): lab-order links open nothing while Home Collection is hidden. Back on: drop this
  // test and uncomment the two below.
  it('opens nothing for an order\'s news while Home Collection is hidden', () => {
    expect(notificationTarget('/lab-orders')).toBeNull();
    expect(notificationTarget('/lab-orders/123')).toBeNull();
  });

  // it("opens Home Collection for an order's news", () => {
  //   // PortalLabOrderController links every status change this way.
  //   expect(notificationTarget('/lab-orders')).toEqual({ screen: 'homeCollection' });
  // });
  //
  // it('opens the order itself once a link names it', () => {
  //   expect(notificationTarget('/lab-orders/123')).toEqual({ screen: 'labOrder', orderId: 123 });
  //   expect(notificationTarget('/lab-orders?orderId=45')).toEqual({ screen: 'labOrder', orderId: 45 });
  //   expect(notificationTarget('/lab-orders/0')).toEqual({ screen: 'homeCollection' });
  //   expect(notificationTarget('/lab-orders?orderId=x')).toEqual({ screen: 'homeCollection' });
  // });

  it('opens the conversations when the reply names no thread', () => {
    expect(notificationTarget('/messages')).toEqual({ screen: 'messages' });
    expect(notificationTarget('/messages?doctor=7')).toEqual({ screen: 'messages' });
  });

  it("opens an appointment's own page", () => {
    // AppointmentService links the patient's notices this way.
    expect(notificationTarget('/appointments/3295')).toEqual({
      screen: 'appointment',
      appointmentId: 3295,
    });
    expect(notificationTarget(' /appointments/12/ ')).toEqual({
      screen: 'appointment',
      appointmentId: 12,
    });
  });

  it('opens the list a section link names', () => {
    expect(notificationTarget('/follow-ups')).toEqual({ screen: 'followUps' });
    expect(notificationTarget('/appointments')).toEqual({ screen: 'appointments' });
    expect(notificationTarget('/appointments/0')).toEqual({ screen: 'appointments' });
    expect(notificationTarget('/prescriptions/88')).toEqual({ screen: 'prescriptions' });
    expect(notificationTarget('/reports?tab=lab')).toEqual({ screen: 'reports' });
    expect(notificationTarget('/doctors/23248')).toEqual({ screen: 'findDoctors' });
    expect(notificationTarget('/Profile')).toEqual({ screen: 'profile' });
  });

  it('has nowhere to go for staff pages or no link', () => {
    expect(notificationTarget('/doctor/appointments')).toBeNull();
    expect(notificationTarget('/admin/dashboard')).toBeNull();
    expect(notificationTarget('')).toBeNull();
    expect(notificationTarget(null)).toBeNull();
    expect(notificationTarget(undefined)).toBeNull();
  });
});

describe('notification row labels', () => {
  // Every screen a notification can open needs its "View …" label in both
  // languages — without one the row shows the raw key.
  const LINKS = [
    '/appointments/41',
    '/appointments',
    // HOME-COLLECTION-OFF (2026-12-08): back in the list with Home Collection.
    // '/lab-orders',
    // '/lab-orders/123',
    '/messages?doctor=23248&patient=2313',
    '/messages',
    '/follow-ups',
    '/prescriptions',
    '/reports',
    '/doctors',
    '/profile',
  ];

  it.each(['en', 'bn'])('has a label for every screen in %s', language => {
    const open = require(`../assets/locales/${language}.json`)?.notifications?.open ?? {};
    LINKS.forEach(link => {
      const screen = notificationTarget(link)?.screen ?? '';
      expect(screen).not.toBe('');
      expect(typeof open[screen]).toBe('string');
      expect(open[screen].length).toBeGreaterThan(0);
    });
  });
});

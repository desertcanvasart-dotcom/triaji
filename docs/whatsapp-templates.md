# WhatsApp templates

WhatsApp delivers ordinary text only within 24 hours of the person's last message to us (Meta error
131047 otherwise). To write to someone first, the message must be a template that Meta approved.

## Payment reminder

Sent by the "إرسال تذكير" button in the admin payments panel.

Submit one template in two languages, under the **same name**:

- **Name:** `payment_reminder`
- **Category:** Utility
- **Languages:** Arabic (`ar`) and English (`en`; not `en_US` or `en_GB`)

The code sends three body values (facility, reference, amount) and one button value (the reference).
Changing their number or order needs a code change; changing the words around them does not.

### Arabic

Body:

```
تذكير: عندك فاتورة لسه ما اتدفعتش في {{1}}.

رقم المرجع: {{2}}
المبلغ: {{3}} جنيه

تقدر تدفع أونلاين من الزر اللي تحت. لو دفعت بالفعل، تجاهل الرسالة دي.
```

Footer: `دكتور تريو`

Button (Visit website, dynamic URL): `ادفع دلوقتي` → `https://app.doctortrio.online/ar/pay/{{1}}`

Sample values: `عيادة النور`, `PAY-2026-000123`, `250.00`; button: `PAY-2026-000123`

### English

Body:

```
This is a reminder of an unpaid bill from {{1}}.

Reference: {{2}}
Amount: EGP {{3}}

You can pay online with the button below. If you have already paid, please ignore this message.
```

Footer: `DoctorTrio`

Button (Visit website, dynamic URL): `Pay now` → `https://app.doctortrio.online/en/pay/{{1}}`

Sample values: `Al Nour Clinic`, `PAY-2026-000123`, `250.00`; button: `PAY-2026-000123`

### Turning it on

After **both** languages are approved, set `WHATSAPP_PAYMENT_REMINDER_TEMPLATE=payment_reminder` on
the admin app. While it is empty, reminders go out as ordinary text.

## Other messages that need templates (not converted yet)

The app has no incoming WhatsApp handling, so no message is ever a reply: each one below starts a
conversation and reaches only people who happened to write to us in the last 24 hours. The SMS
fallback runs only when WhatsApp refuses a message straight away, not when it fails it later.

| Group | Messages in use | If WhatsApp refuses |
| --- | --- | --- |
| Login codes (patient) | 6-digit code. Needs an **Authentication** template, not Utility | SMS |
| Password reset codes (doctors, admins) | 6-digit code, also **Authentication** | SMS, plus email |
| Bookings | Confirmed (online, by reception) | SMS |
| Bookings | Confirmed after online payment, cancelled because payment expired, follow-up scheduled, follow-up reminder | Nothing |
| Queue | Your number, almost your turn, your turn. The clinic's free-text note cannot be one fixed template | Nothing |
| Payments | Receipt, invoice payment expired | Nothing |
| Labs | Results ready (patient and doctor) | Nothing |
| Chat | New message from your doctor | App notification |
| Health | Vaccine due or overdue, child turning 18, critical reading, weekly summary | Nothing |
| Phone line | Missed callback, transfer to staff, emergency instructions, summary to the facility's agent | Nothing |
| Staff | Doctor account approved or rejected | SMS and email are always sent too |
| Staff | ICU transfer request and patient on the way, claims deadline | Nothing |
| Family doctor | Relationship confirmed or ended | Nothing |

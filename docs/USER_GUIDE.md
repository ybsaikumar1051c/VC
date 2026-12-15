# User guide

For committee members: how to record money, run the laddu auction, and keep the accounts clean.

## Roles at a glance

| | Admin | Treasurer | Member |
|---|:-:|:-:|:-:|
| Record Chandha, bids and expenses | ✓ | ✓ | ✓ |
| Verify money received, record auction payments | ✓ | ✓ | |
| Approve and pay expenses | ✓ | ✓ | |
| Reverse ledger entries, export reports | ✓ | ✓ | |
| Invite members, change roles, festival settings, audit log | ✓ | | |

Admins can adjust what treasurers and members may do under **Committee → Permissions**.

## Chandha (donations)

1. Tap **Record Chandha**. Pick the donor (or add a new one with name, phone and area), enter the amount, and choose cash, UPI, bank transfer or cheque. For UPI or bank transfers, add the transaction ID.
2. Choose the **Status**. Pick **Collected** if the money is in hand: it is added to the balance with a receipt straight away. Pick **Pending** if the donor has promised but not paid yet: it doesn't count in the balance. After **Save Chandha** a fresh form opens straight away for the next donor (payment mode and status carry over), and the entry appears under **Saved just now** with its receipt.
3. In the **Chandha** list, every row has a status dropdown (**Collected**, **Pending**, **Cancelled**) and the amount can be clicked to correct it. Change a Pending one to Collected when the money comes in.

You don't enter a date. The app records it for you: the day the Chandha is marked Collected.

Corrections never rewrite the ledger. Changing the amount of a collected Chandha, moving it back to Pending, or cancelling it adds a reversal entry, and the old receipt is cancelled; a corrected amount gets a new receipt. Chandha has no separate verify step; bills still go through approve and pay under **Expenses**.
4. Tap **Receipt** to download a PDF for the donor.

If a Chandha was wrong, set it to **Cancelled** or correct the amount from the list. Nothing is ever deleted, so the history stays honest.

## Laddu auction

1. **Laddu Auction → New auction**: set the item (for example "Ganesh Laddu 11 kg") and the base price.
2. The **live screen** shows the current highest bid in large type, which works well on a projector. Start typing the bidder's name: matching donors appear, and picking one links the bid to that donor so a win shows on their profile. For someone who isn't a donor, just type the name and press Enter. Then enter the amount, or use +₹500 / +₹1,000 for quick raises. A bid must be higher than the current highest.
3. Tap **Close auction** to declare the winner.
4. When the winner pays, the treasurer taps **Record payment**. A receipt is issued and the amount enters the ledger.

## Expenses

1. **Add expense**: choose the category, give a title, vendor and amount, and attach a photo of the bill.
2. A treasurer or admin **approves** it (or rejects it with a reason). You can't approve your own bill unless you're an admin.
3. When the money is actually paid, the treasurer picks **Mark paid** and enters how it was paid. Only then does it leave the balance.

Each bill's status in the list is a dropdown that offers only the next steps that make sense: **Approve**, **Reject**, **Mark paid**, **Back to approval**, **Send for approval again** (after a rejection) and **Reverse payment**. Steps your role can't take are greyed out.

Use the pencil to **edit** a bill (yours, or any bill if you're an approver):
- Changing the amount or category of an approved bill sends it back for approval.
- Editing a rejected bill sends it for approval again.
- A paid bill's amount is locked. Reverse the payment first; the ledger keeps both entries.

Set budgets per category under **Expenses → Categories** to see spending against them.

## Ledger and balance

- **Ledger** lists every credit (money in) and debit (money out). The balance at the top is always credits − debits.
- To correct a mistake, open the entry and tap **Reverse**, giving a reason. An opposite entry is added and the original is marked reversed.
- Export the ledger as CSV or as a PDF statement.

## Next year's festival

The same festival comes round every year with mostly the same donors, so you don't re-enter them.

1. In **Settings → Festival**, tap **Start next year**. The name, year and dates are filled in one year ahead. Change them if needed, and set the Chavithi date when it's known.
2. Choose what to carry forward: the **donor list**, the **closing balance** (posted once as the new opening balance), the **committee** with their roles, and the **expense categories and budgets**.
3. Last year's festival stays exactly as it was. Switch between years from the festival menu at the top.

Afterwards:
- **Donors** shows what each person gave last year. The **Not given yet** tab with **Highest last year** sorting is a ready-made list of who to visit.
- When you record Chandha for a returning donor, the form shows "Gave ₹X last year" with a button to use the same amount.
- The dashboard cards show the change against last year, and **Reports → Compare years** puts the years side by side.

Created last year's festival separately? Use **Link an existing year** in Settings instead. Donors are matched by phone number. Linked the wrong festival? **Unlink** undoes it without touching any money records.

### Festival years

The festival menu at the top lists every year of the festival: the active year is **Current**, earlier ones are **Completed**. Pick a year to see its collections, expenses and reports exactly as they were. From the same menu, admins can **Add next year** (carry forward) or **Add an earlier year** to type in old records. The donor list is copied back so you only enter the amounts.

If last year's balance wasn't carried when the years were linked, **Settings → Festival years** offers **Carry it forward** (posted once).

## Donor profiles

Open any donor to see every year side by side: Chandha per year, each gift, laddu auction wins, bids and sponsorships. **Record Chandha** on the profile opens the form with the donor and last year's amount filled in.

## Events & reminders

Add the pratishtapana, laddu auction, cultural nights, procession and committee meetings under **Events & reminders**, each with how many days before to remind. Due reminders show on the bell at the top and on the dashboard. Tap **Turn on** to get pop-up notifications on that phone while the app is open. **Add to phone calendar** downloads a calendar file with alarms, so reminders ring even with the app closed. Next year gets the same events with the dates moved.

## Sponsors

Record who sponsors the idol, annadanam, lighting or flowers, in cash or in kind. Mark each one **fulfilled** when done. Next year, everyone is carried over as **To confirm**. Cash from a sponsor is recorded as Chandha (the **Record as Chandha** button does this), so the ledger stays the single record of money.

## WhatsApp messages

By default the app uses WhatsApp click-to-chat. It writes the message, WhatsApp opens with it ready, and you tap **Send**. There is no cost. Automatic sending is optional (see below).

- **Call and WhatsApp buttons** are on every Chandha row, Chandha details, Donors, the donor profile, and the auction winner and bidders. WhatsApp opens a box with the right message already picked: **Thank you** for collected Chandha, **Payment reminder** for pending, **Auction winner** for unpaid laddu winners. Pick another message or change the words before sending.
- **Manage → WhatsApp messages** sends to many people:
  1. Choose a message: Thank you, Payment reminder, Festival greeting, Live auction, Auction winner, Event invite, or your own.
  2. The people are picked for you. Thank you goes to donors who gave, reminders to donors with pending Chandha (with their pending total), greetings and invites to all donors, or only those who gave or have not given yet. Untick anyone you want to leave out.
  3. Tap **Send to <name>**. WhatsApp opens; send it, come back, and tap again for the next person. The progress bar remembers who got the message today.
  4. For a greeting, event or live auction, **Send to a group** sends one message to a WhatsApp group or broadcast list.
- **Templates** (admins): **Settings → General → WhatsApp message templates**. Start from English or తెలుగు, edit the words, and set the signature and the UPI ID shown in payment reminders. Words in {curly brackets} like {name}, {amount}, {festival}, {receipt}, {item}, {bid}, {event}, {date}, {time}, {place} and {upi} are filled in. A line is left out when its value is empty. Everyone on the committee uses the saved texts.

### Automatic WhatsApp (optional, paid)

With a WhatsApp Business number (Meta's WhatsApp Business Cloud API), the app can send messages itself instead of opening WhatsApp for each person.

- **Set up** (whoever runs the API): put `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` in the API settings (`backend/.env` or Worker secrets), plus `WHATSAPP_BUSINESS_ACCOUNT_ID` to pick templates from a list. Use a permanent System User token: the temporary token from API Setup stops working after 24 hours. Never paste the token into the app or a chat.
- **Templates**: WhatsApp only lets businesses start a chat with a template Meta has approved. Create them in WhatsApp Manager with numbered values, for example `Namaste {{1}} garu, thank you for your Chandha of {{2}} for {{3}}.` Then in **Settings → General → Automatic WhatsApp**, pick the template for each message and choose what goes in {{1}}, {{2}}… (Name, Amount, Festival…). **Send hello_world** checks that everything works.
- **Sending**: on **WhatsApp messages**, a message with a template shows **Send automatically to N**. Check the values in the confirm box and send. Each person gets a Sent tick or the reason it failed. The WhatsApp box on a Chandha row has **Send automatically** too. **Sent automatically** at the bottom shows Sent → Delivered → Read when delivery reports are set up (`WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, and the webhook URL `https://<your API>/api/v1/whatsapp/webhook` in the Meta app).
- **Cost and limits**: Meta charges for each template message. Meta's test number can only send to the up to 5 numbers added under API Setup. A new business number starts with a daily limit that grows as you send good-quality messages.

## Import from Excel

Use this to bring old registers into the app: **Manage → Import from Excel** (admins), or the button on the Donors page.

1. Choose **Chandha (donors)** or **Bills (expenses)**. **Sample file** gives a sheet with the right columns.
2. Choose the Excel (.xlsx) or CSV file. The app finds the header row, even under a title, and guesses which column is Name, Phone, Amount, Year and so on. Telugu headers like పేరు work too. Check each field and change it if the guess is wrong. If the sheet has no Year column, pick the year for rows without a date.
3. Press **Check rows**. Nothing is saved yet. You see every row: **New donor**, **Known donor**, **Already imported**, or **Problem** with the reason (for example, "Amount 'abc' is not a number"). A "Total" line at the bottom is ignored.
4. Press **Import**.

How it works:
- **Which year:** the Year column, else the year of the Date, else the year you picked. A year that is not in the app yet (for example 2023) is created automatically, not active, and linked to the other years.
- **Same donor:** if a donor with the same phone number is already in that year, the Chandha is added to that donor, and no second donor is made. This works even if the file spells the name differently, or writes the number as +91 or with spaces. The receipt uses the name already saved in the app, and the preview shows "Known donor · same phone". With no phone, the name is used. Only donors not found are created, with name and phone, and they are linked to the same person in the year before so the donor's history shows every year.
- **Chandha** is saved as **Collected**, with a receipt, and counted in that year's balance on its date. **Bills** wait for approval as usual.
- **Same file twice:** importing a file again skips the rows already imported, so you can fix the problem rows in the file and import it again.
- **Mistakes:** cancel the Chandha or edit the bill as usual. The ledger keeps the reversal.

## Reports

- **Collection report**: received and pending amounts, totals by payment mode and area, top donors, auction results.
- **Expense report**: paid and awaiting amounts per category, budget tracking, top vendors.
- **Balance sheet**: income and expenditure statement to present at the committee meeting. Export it to PDF and share it on WhatsApp.
- **Compare years**: Chandha, auctions, expenses and balance year by year, spending per category, and how many of last year's donors gave again.
- The **dashboard** also shows what was collected every year, the laddu winners of every year, this year's sponsors, and upcoming events.

## Tips

- Verify cash the same day it's handed over.
- Use the donor's phone number so repeat donors are matched automatically.
- Check **Pending verification** on the dashboard at the end of each day. It should reach zero before the immersion day.
- Admins can see the **Audit log**: every change, who made it, and when.

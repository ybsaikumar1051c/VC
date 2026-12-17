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
5. Mistake? Open the auction: tap the **status** next to its name to change it (Bidding open, Awaiting payment, Paid, Cancelled), or tap the **winning amount** to correct it. If money was already received, the old entry is reversed and the corrected one posted, and the receipt is reissued.
6. Winner will pay later? Tap **Pay next year** and choose the interest for one year (0% for none). The laddu shows in next year's festival as **Awaiting payment** for bid + interest; if next year isn't started yet, it is added the moment you start it. Next year, tap **Record payment** as usual, and the money counts as that year's income. Still not paid? Tap **Pay next year** again: the interest is added on the new total, and it moves on another year. **Undo** works while next year's laddu is still unpaid.

## Expenses

1. **Add expense**: choose the category, give a title, vendor and amount, and attach a photo of the bill. On a phone, **Take photo** opens the camera; **Gallery / files** lets you pick from the gallery, Google Photos, Files or Drive (several at once; iPhone HEIC photos and PDFs work too). To remove a wrong photo, open it and tap **Delete** (the person who uploaded it, or an admin).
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
2. Choose what to carry forward: the **donor list**, the **closing balance** (posted as the new opening balance; you can switch it off or on later with **Carry forward previous year's amount** under Festival years), the **committee** with their roles, and the **expense categories and budgets**.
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

**Official name:** edit a donor and fill **Official name**: the full name with surname, e.g. *Yerram Bhaskar Reddy*. Receipts (Chandha and auction wins) and WhatsApp messages use it; leave it empty to use the list name. Search finds donors by either name.

Open any donor to see every year side by side: Chandha per year, each gift, laddu auction wins, bids and sponsorships. **Record Chandha** on the profile opens the form with the donor and last year's amount filled in.

## Events & reminders

The bell counts reminders you haven't opened yet. Open one, or tap **Mark all as read**, and the count goes down. A reminder shows as new again when its day changes ("In 3 days" → "Tomorrow").

Add the pratishtapana, laddu auction, cultural nights, procession and committee meetings under **Events & reminders**, each with how many days before to remind. Due reminders show on the bell at the top and on the dashboard. Tap **Turn on** to get pop-up notifications on that phone while the app is open. **Add to phone calendar** downloads a calendar file with alarms, so reminders ring even with the app closed. Next year gets the same events with the dates moved.

## Sponsors

Record who sponsors the idol, annadanam, lighting or flowers, in cash or in kind. Mark each one **fulfilled** when done. Next year, everyone is carried over as **To confirm**. Cash from a sponsor is recorded as Chandha (the **Record as Chandha** button does this), so the ledger stays the single record of money.

## WhatsApp messages (free)

The app uses WhatsApp click-to-chat. It writes the message, WhatsApp opens with it ready, and you tap **Send**. There is no cost, and nothing is sent automatically.

- **Call and WhatsApp buttons** are on every Chandha row, Chandha details, Donors, the donor profile, and the auction winner and bidders. WhatsApp opens a box with the right message already picked: **Thank you** for collected Chandha, **Payment reminder** for pending, **Auction winner** for unpaid laddu winners. Pick another message or change the words before sending.
- **Manage → WhatsApp messages** sends to many people:
  1. Choose a message: Thank you, Payment reminder, Festival greeting, Live auction, Auction winner, Event invite, or your own.
  2. The people are picked for you. Thank you goes to donors who gave, reminders to donors with pending Chandha (with their pending total), greetings and invites to all donors, or only those who gave or have not given yet. Untick anyone you want to leave out.
  3. Tap **Send to <name>**. WhatsApp opens; send it, come back, and tap again for the next person. The progress bar remembers who got the message today.
  4. For a greeting, event or live auction, **Send to a group** sends one message to a WhatsApp group or broadcast list.
- **Templates** (admins): **Settings → General → WhatsApp message templates**. Start from English or తెలుగు, edit the words, and set the signature and the UPI ID shown in payment reminders. Words in {curly brackets} like {name}, {amount}, {festival}, {receipt}, {item}, {bid}, {event}, {date}, {time}, {place} and {upi} are filled in. A line is left out when its value is empty. Everyone on the committee uses the saved texts.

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

## Language: English or తెలుగు

Switch the whole app to Telugu from the account menu (your initials, top right), **Settings → General → Language / భాష**, or the switch under the sign-in form. Menus, buttons, statuses, reports, dates and error messages change; the choice is remembered on that phone or computer. Names, areas, bill titles and notes stay exactly as they were typed. PDF and Excel exports stay in English.

For developers: Telugu text lives in `frontend/src/i18n/te.json` (English text → Telugu). New screens show in English until their text is added there.

## Tips

- **Searching:** type words in any order ("reddy ramesh" finds Ramesh Reddy). Phone numbers work with or without spaces, +91 or a leading 0. An amount like `500`, `₹5,000` or `1,00,000` finds entries of exactly that amount. Spelling differences are forgiven too: "sreenivas" finds Srinivas, "dasarath" finds Dhasarath, "baskar reddi" finds Bhaskar Reddy.
- **Signature on messages:** WhatsApp messages end with your committee name (Festival settings). Type your own in **Settings → General → Signature** to change it, and use `{committee}` anywhere in a message for the committee name.
- Verify cash the same day it's handed over.
- Use the donor's phone number so repeat donors are matched automatically.
- Check **Pending verification** on the dashboard at the end of each day. It should reach zero before the immersion day.
- Admins can see the **Audit log**: every change, who made it, and when.

## Committee members and donors

- **Invite from the donor list:** in Committee, tap **Invite member** and use **From the donor list** to pick a donor; their name and email are filled in. If the donor had no email, the one you type is saved on the donor.
- **Linked by email:** a member and a donor with the same email are the same person. Members show a **Donor** badge (tap it to open the donor), and a donor's page shows **Committee member/treasurer/admin**.
- **Add as donor:** a member who is not on the donor list has an **Add as donor** button.
- **Invite to committee:** on a donor's page, admins can invite that donor straight away.
- **Resend invite / Send password reset link:** in Committee, open a member's ⋮ menu. Each email link works only once; an expired link opens the sign-in page with a message.

## Changing many at once (Chandha and Expenses)

A change for many rows goes to the server in one go (up to 50 rows per request), and people get one summary notification instead of one per bill.

- Tick the box on each row, or the box in the header to **select all on this page**. Once the page is selected, **Select all N** picks every record that matches the current tab, search and filters.
- Use **Change status…** in the bar that appears. Chandha: Collected / Pending / Cancelled. Expenses: Approve, Mark paid, Back to approval, Reject, Reverse payment. The number next to each option is how many of the selected rows it applies to; the others are left as they are.
- Each record goes through the same rules and ledger entries as changing it on its own. If some cannot be changed (for example a bill you submitted yourself needs someone else to approve it), the message says how many and why.

## Exporting to Excel or PDF (Chandha, Expenses, Donors)

- Click **Export** on the Chandha, Expenses or Donors page. Choose which records (all, what the page shows now, ticked rows, or a quick choice such as *Pending only* or *Not given yet*), and tick the columns you want. A column is kept even when it is empty.
- **Download Excel** or **Download PDF**: both use the same choices. PDFs show amounts as "Rs." (the PDF font has no ₹ sign).
- **Extra empty rows** (5, 10, 20, 50 or any number) add numbered blank rows after the list, to write in new entries.
- **Empty sheet (no records)** downloads only the column headings, your extra columns and the empty rows, as a blank form to fill in by hand.
- **Extra empty columns** add headed blank columns, such as *Amount received* or *Signature*, to fill in by hand after printing. *Taller rows for writing* leaves room in each row.
- The sheet has a title, a coloured header that repeats on every printed page, borders on every cell, ₹ amounts and a total line. It prints across one page width. Your column choices are remembered for next time.

## Paid-on date for bills, and the dashboard cash flow

- **Mark paid** asks for the **Paid on** date: the day the money actually left. The ledger entry is dated that day. It defaults to today, or to the bill's own date once the festival is over. When marking several bills paid at once, tick **Use each bill's own date** to date each one by its bill.
- The **Ledger** shows the booked date; when an entry was entered on a later day, "recorded <date>" appears under it.
- The dashboard **Cash flow** covers the whole festival, from its start to today (or its last day), and further when entries are dated later. Long spans are shown week by week. The opening balance is not counted, because it is carried money, not festival cash flow.

## Installing Chanda Book as an app

- **Android (Chrome):** tap **Install** on the banner, or **Install app** in the More menu (or the profile menu). The app gets its own home-screen icon and opens full screen.
- **iPhone (Safari):** tap **Install** and follow the two steps: **Share → Add to Home Screen**.
- Updates arrive by themselves: the app always loads the latest website. Without internet it shows a "You're offline" page.
- Long-press the app icon on Android for shortcuts: Record Chandha, Add expense, Ledger.

### An Android app file (APK) to share

1. Open https://www.pwabuilder.com, paste `https://chanda-book-one.vercel.app` and start.
2. Choose **Package for stores → Android → Generate package**, and download the zip. It has the `.apk` to share (WhatsApp, Files) and the `.aab` for Google Play.
3. Keep the signing key file from the zip safe: the same key is needed for every future version of the app.
4. The zip also has `assetlinks.json`. Add it to the website at `/.well-known/assetlinks.json` so the app opens without a browser bar. (Done for package `com.chandabook.app`. A new signing key or package ID needs a new `assetlinks.json`.)
5. For updates, generate again with the **same signing key** and a higher version and version code (e.g. `1.0.0.1`, code `2`). Website changes reach the app without a new APK.

## Notifications

Get a phone or computer notification when a bill needs approving, is approved, rejected or paid. Nobody is notified about their own action.

1. Open **Settings → Profile → Notifications** and turn on **Notifications on this device**. Allow the browser prompt.
2. Tap **Send a test notification** to check it works. Tapping a notification opens that bill.
3. Do this on each phone or computer you use. Signing out turns notifications off on that device.

- **Who gets what:** a new bill goes to people who can approve bills; an approved bill goes to people who can pay and to whoever submitted it; rejected and paid bills go to whoever submitted them.
- **iPhone / iPad:** needs iOS 16.4 or newer, and Chanda Book must be added to the Home Screen first (Share → Add to Home Screen). Open it from there, then turn notifications on.
- **Blocked by mistake?** Allow notifications for the site in the browser or phone settings, then turn them on again here.

Expense Split App: Feature List
Working draft · December 2026
Every feature below is in v1 unless it is listed under ‘Not in v1’. IDs are for reference during development.
A. Accounts and profile
ID
	Feature
	Explanation
	A1
	Sign up and login
	Email and password. Email verification and password reset are included. Handled by Supabase Auth.
	A2
	Profile
	Name, phone number and photo. The phone number is what friends use to find you.
	A3
	Payment methods
	Save bank account or IBAN, Raast ID, JazzCash, Easypaisa, or any other method as a free-form entry. Each has a title, account holder name and number. One can be set as default. Friends and group members see these with a copy button, so nobody has to ask for an account number again.
	A4
	Personal QR code
	Every profile has a QR code that other users scan to send you a friend request.
	A5
	Account settings
	Edit profile, change password, log out.
	B. Friends
ID
	Feature
	Explanation
	B1
	Add friend by QR scan
	Scan a friend’s profile QR with the in-app scanner. This is the fastest way when you are sitting together.
	B2
	Add friend by phone number
	Type a full phone number to find a user. Search is exact-match only, so nobody can browse the user list.
	B3
	Friend requests
	The other person gets a push notification and accepts or declines. Payment details are shared only after acceptance.
	B4
	Friend list
	See all friends, remove a friend, or block a user.
	B5
	People list (replaces B1–B4)
	Private per-user list of people you share a group with (plus anyone you starred or nicknamed). Shows Favourites (up to 50), Recent (top 5 calculated live from shared groups and bills, never stored), and All people, with search by nickname, real name or phone. Private nicknames appear on screen while real names stay visible on payment/confirmation screens and WhatsApp. No friend requests or stranger search.
	C. Groups
A group is one trip or outing (3 friends, 5, or many more) with its own members, expenses and balances.
ID
	Feature
	Explanation
	C1
	Create group
	Give it a name and pick friends from your friend list. Invited friends get a push notification and an in-app invite. Creating a group should take about ten seconds.
	C2
	Group QR code and unique ID
	Every group gets a QR code and a random unique ID at creation. Any group member can view, copy and share them while the group is live.
	C3
	Join Group button
	On the dashboard. Scan a group QR or paste a unique ID to join instantly. This works for people who are not at the table.
	C4
	Pause joining and regenerate code
	The creator can pause joining at any time, and can issue a new code if the old one leaks. The old code stops working immediately.
	C5
	Members list
	Everyone in the group, with their balance status. The group is notified whenever someone joins.
	C6
	Leave group
	A member can leave only when their balance is zero, so the ledger never breaks.
	C7
	Group dashboard
	Shows total expense, total pending, each person’s status (paid, pending, confirmed), your own amount to pay, and the funder’s account details. Updates live.
	C8
	Archive group
	When every balance is settled, the group can be archived. History stays readable and the join code stops working.
	D. Expenses
ID
	Feature
	Explanation
	D1
	Add expense
	Title, date, category, total, who paid (the funder), and who took part. Only the people involved are notified.
	D2
	Multiple funders
	More than one person can pay one bill, for example two people each paying part of it. The app works out who owes whom.
	D3
	Equal split
	The total is divided equally among participants. Any leftover rupees go to the funder so the shares add up exactly.
	D4
	Split by item
	Add items with prices and mark who shared each one. An item shared by two people is split between those two.
	D5
	Custom amounts
	Type an amount for each person. The app checks that the amounts add up to the total.
	D6
	Tax, service charge and tip
	Entered as separate lines and split equally among everyone.
	D7
	Categories
	A fixed list (food, fuel, hotel, travel and so on) plus categories you create yourself.
	D8
	Edit your own side
	A member can change their own items or share freely until the funder confirms a payment on that expense.
	D9
	Change the shared bill
	Changing the total, items or funders sends a change request. The funder (not necessarily the group creator) must approve it. With several funders, all must approve.
	D10
	Expense lock
	Once a funder confirms a payment against an expense, the expense is locked.
	D11
	Edit history
	Every change is recorded with who changed what and when, visible to participants. This settles disputes.
	D12
	Delete expense
	Treated as a change request on the shared bill. A locked expense cannot be deleted.
	E. Balances and payments
The app tracks and reminds. Real money is sent outside the app (bank, Raast, JazzCash, Easypaisa).
ID
	Feature
	Explanation
	E1
	Direct balances
	By default you owe the person who paid the bill. Balances are calculated from expenses and confirmed payments, so they cannot drift.
	E2
	Pay screen
	Shows how much you owe each funder, their saved account details, and a copy button for each number.
	E3
	I paid
	After paying outside the app, tap I paid. You can enter the amount and add a note. The funder is notified.
	E4
	Confirm or reject
	The funder confirms (the balance clears) or rejects with a reason (the balance stays). The funder sees who paid and how much.
	E5
	Partial payments
	A payment can be smaller than the amount owed. The remaining balance stays open.
	E6
	Simplify button
	Optional. Shows the fewest payments that would settle the whole group, as a preview, before anything changes.
	E7
	Pending summary
	Per group and overall: total pending, who still owes, who is owed.
	E8
	Total view
	Adds up what you and one other person owe each other across all active shared groups, subtracts one side from the other, and lets you settle the full net amount (or Rs 0 when even) with one payment and one confirmation. Locks covered bills and keeps a settlement history. Existing per-group and partial payments stay unchanged.
	F. Notifications and reminders
ID
	Feature
	Explanation
	F1
	Push notifications
	Free and instant on Android and iPhone. Tapping one opens the exact group or expense.
	F2
	In-app inbox
	Keeps a record of every event with read and unread state, in case a push is missed.
	F3
	Overdue reminders
	Balances that stay open for several days trigger automatic reminders to the person who owes.
	F4
	WhatsApp button
	Opens WhatsApp with a ready message: the bill, the person’s amount and the funder’s account details. Send it to one person or the group chat. It is manual and free, with no WhatsApp API.
	Events that send a push and an inbox entry:
Event
	Who is notified
	Friend request sent or accepted
	The other person
	Invited to a group
	The invited friend
	Someone joined the group
	All members
	Expense added
	The participants and the funders
	Change request on a shared bill
	The funders
	Change approved or rejected
	The person who asked
	I paid
	The funder
	Payment confirmed or rejected
	The person who paid
	Balance overdue
	The person who owes
	Total settlement sent
	The other person
	Total settlement confirmed or rejected
	The person who sent it
	Total settlement outdated (covered bill changed)
	Both people, except the person who made the change
	Added directly to a group
	The added person (one notification opening the group) and existing active members (one summary notification per action)
	Removed from a group by the creator
	The removed person (opens Home)
	Directly added person declined ("I'm not part of this")
	The person who added them, if still an active member
	Share changed on an edited bill
	Each participant whose share changed (or was added/removed), except the requester and the person who approved or edited
	G. Personal spending tracking
ID
	Feature
	Explanation
	G1
	My Spending
	A tab that sums your share of expenses across all groups for the month. If you pay an Rs 8,000 bill and your share is Rs 2,000, your spending is Rs 2,000.
	G2
	Category breakdown
	Where your money went this month, by category.
	G3
	Month comparison
	Compare this month with previous months.
	G4
	Expense list
	Tap a month or category to see the individual expenses behind the total.
	H. Rules the app follows
* Amounts are whole rupees (PKR). No decimals.
* Shares must add up to the total, and payer amounts must add up to the total, or the expense cannot be saved.
* Late joiners share only the expenses added after they joined.
* Only app users can be in groups. There are no placeholder names.
* Any group member can view and share the group QR and ID. The creator can pause joining or regenerate the code.
* Members edit their own side freely until the funder confirms a payment. Changes to the shared bill need the funder’s approval. Confirmed expenses lock.
* You can leave a group only when your balance is zero.
* Account details are visible only to accepted friends and members of a shared group
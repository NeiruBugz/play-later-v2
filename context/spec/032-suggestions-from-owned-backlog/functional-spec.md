# Functional Specification: Suggestions from the Owned Backlog

- **Topic:** Home shows up to three games from the person's own backlog as suggestions for what to play next. Each one gives a plain reason: it matches the genres they rate highly, someone they follow is playing it, or it is short. From a suggestion they can put the game in Up Next, start playing it, or set it aside for now.
- **Status:** Completed
- **Author:** Nail Badiullin

---

## 1. Overview and Rationale (The "Why")

SavePoint is a tool for mindful gaming: choose the next game deliberately from what you already own, play at your own pace, and remember what it gave you. Home already asks about the games the person has chosen: the ones they are playing, and the first one in their Up Next queue.

What Home does not help with came up in a recorded session in November 2026, in which the author used the app and said his thoughts aloud: **the current game doesn't fit tonight, and picking something else from a long backlog is the hard part.** Faced with a flat list of dozens or hundreds of games, he ends up browsing the library or not playing at all. This is **choice paralysis**. Solving it is the reason for this work.

SavePoint will suggest a few games the person already has and hasn't started, each with a short, honest reason. Three ideas shape the design:

- **Few picks, each for a different reason.** Research on recommendation lists shows that a short, varied list (around 3–5 items) satisfies people as much as a long one and is easier to choose from. SavePoint shows at most three.
- **Reasons, not scores.** Each suggestion says why it is there, in plain words: "You rate Horror games highly", "Alex is playing this", "A short one: about 2 evenings". There are no match percentages, rankings or "you should" language.
- **Calm, not pushy.** Nothing suggests buying, nothing hurries the person, and nothing counts how big the backlog is. A suggestion can be set aside with one tap and won't return for two weeks.

**Success looks like:** when the author sits down to play and his current game doesn't fit, he picks the next game from Up Next or a suggestion, not by browsing the whole library. He keeps opening SavePoint at least once a week.

---

## 2. Functional Requirements (The "What")

### Terms used below

- **Library:** every game a person has added to SavePoint, by hand or from Steam.
- **Statuses:** each library game is **Want** (not started), **Playing** or **Done**. A Done game may carry a private reason, **Finished** or **Let go** (stopped playing it, which is a normal ending). Only its owner sees that reason.
- **Owned:** a library game the person has not marked "I don't own it yet". Games are owned by default.
- **Backlog:** the person's owned Want games.
- **Up Next:** the person's short, ordered queue of up to 5 games to play soon.
- **Home:** the first screen after signing in. In order, it shows the "Continue …?" question, the Up Next shelf, "Also playing" (or "Nothing playing right now" when no game is Playing), "Coming soon", and a one-line count of games by status.
- **Phone layout / desktop layout:** SavePoint's two layouts. Screens narrower than 768 pixels use the phone layout; wider screens use the desktop layout.
- **Today:** the calendar day on the person's device, in the device's time zone.
- **Game catalogue:** the outside game database SavePoint gets each game's cover, release date, genres and length from.
- **Genre:** a category of game from the game catalogue. In this spec the word covers both the catalogue's **genres**, such as "Platform" or "Role-playing (RPG)", and its **themes**, such as "Horror" or "Open world". A game can have several, or none.
- **Evening:** the person's usual play-session length, set in Settings (default 1¾ hours). A game's length is the time the game catalogue gives for reaching the credits, divided by the evening length. It is rounded to the nearest whole evening (halves round up), and is never less than one. It reads "One evening" or "About N evenings". A game with no time in the game catalogue has no known length.
- **Rating:** the person's own score for a game, shown as half-stars from 0.5 to 5.
- **Followed person:** someone the person follows. Following is one-way. A followed person's activity is visible only while their profile is public. Their **name** is the display name shown on their profile, or their username when they have no display name.
- **Steam sync:** connecting a Steam account and pressing Sync brings the Steam library into SavePoint. Its "Also add all games" option adds every found game to the library at once, without opening each game's page.
- **Undo message:** the short message with an **Undo** button that SavePoint already shows at the bottom of the screen after a status change. Suggestions use the same message, with the same placement and duration.
- **Suggestion:** a backlog game that Home puts forward as a possible next game, with a reason.

#### 2.1 Where suggestions appear

- Home gains a **suggestions section**. It sits after "Also playing" (or after "Nothing playing right now" when no game is Playing) and before "Coming soon".
- The section's heading is "**Something else?**"
- It holds **at most three suggestions**. They sit side by side in the desktop layout and stacked one above another in the phone layout.
- Nothing above the section moves. In the phone layout, the "Continue …?" question and the first Up Next cover stay fully visible without scrolling, as they are without the section.
- Suggestions appear **only on the signed-in person's own Home**. They never appear on a profile, to followers, or to anyone else.

- **Acceptance Criteria:**
  - [x] Given the person has suggestions and at least two Playing games, when they open Home, then a section headed "Something else?" appears below "Also playing" and above "Coming soon". _Verified: Home with 2 Playing games reads Also playing, Something else?, Coming soon from top to bottom (docs/screenshots/032-suggestions-from-owned-backlog-home-three-suggestions-390.png)._
  - [x] Given the person has suggestions and no Playing games, when they open Home, then the section appears below "Nothing playing right now" and above "Coming soon". _Verified: order is Nothing playing right now, Something else?, Coming soon (docs/screenshots/032-suggestions-from-owned-backlog-nothing-playing-390.png)._
  - [x] Given the person has one Playing game, three Up Next games and suggestions, when they open Home on a 390×844 phone screen without scrolling, then the "Continue …?" question and the whole first Up Next cover are visible. _Verified: at 390×844 without scrolling, the question sits at 88–113 px and the first cover ends at 652 px, above the bottom nav at 780 px (docs/screenshots/032-suggestions-from-owned-backlog-home-first-viewport-390x844.png)._
  - [x] Given at least two qualifying games exist for each kind of suggestion, when the person opens Home, then the section shows exactly three suggestions. _Verified: two qualifying games per kind, exactly three cards (docs/screenshots/032-suggestions-from-owned-backlog-home-three-suggestions-390.png, docs/screenshots/032-suggestions-from-owned-backlog-home-three-suggestions-desktop-light.png, docs/screenshots/032-suggestions-from-owned-backlog-home-three-suggestions-desktop-dark.png)._
  - [x] Given another signed-in person views this person's public profile, when they look anywhere on it, then no suggestion of this person's is shown. _Verified: the owner's Home had a suggestion; a second signed-in user saw none on the Overview, Library and Activity tabs (docs/screenshots/032-suggestions-from-owned-backlog-public-profile-no-suggestions-390.png)._

#### 2.2 Which games can be suggested

A game can be suggested only if **all** of these are true:

- it is in the person's library with the status **Want**;
- it is **owned** (not marked "I don't own it yet");
- it is **not in Up Next**;
- it is **already released**, as of today. A game with no release date ("TBA") is not released. A game whose release date is known only to the month or year counts as released only once that month or year has ended. These are the same rules the "Continue …?" question and "Coming soon" use.

Playing games, Done games, not-owned games and unreleased games are never suggested.

- **Acceptance Criteria:**
  - [x] Given a Want game marked "I don't own it yet" in a genre the person rates highly, when they open Home, then that game is not among the suggestions. _Verified: only the one eligible game was suggested, and hiding it left nothing to replace it._
  - [x] Given a Want game in Up Next in a genre the person rates highly, when they open Home, then that game is not among the suggestions. _Verified: same run: the queued game never appeared, also after the eligible game was hidden._
  - [x] Given an owned Want game in a genre the person rates highly whose release date is next month, when they open Home, then that game is not among the suggestions. _Verified: same run: the game dated next month never appeared, also after the eligible game was hidden._
  - [x] Given an owned Want game whose release date is known only as the current year, when the person opens Home, then that game is not among the suggestions. _Verified: same run: the game dated only 2026 never appeared, also after the eligible game was hidden._
  - [x] Given a Done game in a genre the person rates highly, when they open Home, then that game is not among the suggestions. _Verified: same run: the Done game never appeared, also after the eligible game was hidden._

#### 2.3 The three kinds of suggestion and their reasons

Each suggestion belongs to one of three kinds. Each kind appears **at most once**, so the section holds up to three suggestions, each for a different reason. They appear, and are chosen, in this order: **taste**, then **followed person**, then **short game**. A kind with no qualifying game is simply absent.

**A game appears at most once.** If the game that would be a kind's suggestion is already shown for an earlier kind, that kind skips it and takes its next qualifying game (2.5). If it has none, the kind is absent.

**1. Taste: "You rate {genre} games highly"**
- A genre counts as one the person **rates highly** when they have rated at least **3** games in their library in it, and those ratings average **4 stars or more**.
- Ratings on every game in the person's library count, whatever its status and whether or not it is owned. Ratings on games removed from the library don't count.
- A game qualifies for taste when at least one of its genres is rated highly. All qualifying games share one turn order (2.5), whatever their genre.
- The reason names one of the game's highly rated genres: the one with the highest average rating, then the one with more rated games, then the first alphabetically.

**2. Followed person: "{name} is playing this" / "{name} played this"**
- A game qualifies when a followed person with a public profile **currently** has it as Playing or Done, and moved it to that status in the **last 90 days**. If that person later moves the game back to Want or removes it, it no longer qualifies because of them.
- The reason reads "{name} is playing this" when that person's game is Playing, and "{name} played this" when it is Done.
- When several followed people qualify for the same game, the reason names the one whose change was most recent.
- A name too long for one line is shortened with "…".
- The reason **never** reveals the followed person's rating, notes, whether they finished or let go of the game, or whether they own it.

**3. Short game: "A short one: {length}"**
- A game qualifies when its length, in the person's evenings and rounded as described in Terms, is **3 evenings or less**.
- The reason reads "A short one: one evening" or "A short one: about N evenings".
- A game with no known length never qualifies.

**What every suggestion shows**
- The game's cover, its title, and the reason in one line.
- Its length ("One evening" / "About N evenings") when known and the reason doesn't already include it. With no known length, no length is shown, and there is no "unknown" label.

- **Acceptance Criteria:**
  - [x] Given the person has rated three horror games 4, 4.5 and 5 stars, Horror is the only genre they rate highly, and exactly one owned, released Want horror game is in their backlog outside Up Next, when they open Home, then the first suggestion is that game with the reason "You rate Horror games highly". _Verified: first card is the only Want horror game, 'You rate Horror games highly' (docs/screenshots/032-suggestions-from-owned-backlog-nothing-playing-390.png)._
  - [x] Given the person has rated exactly two horror games, both 5 stars, when they open Home, then no suggestion gives a horror-based reason. _Verified: two 5-star horror ratings, no horror reason on Home._
  - [x] Given the person has rated three platform games 3, 3.5 and 4 stars, when they open Home, then no suggestion gives a platform-based reason. _Verified: platform ratings 3, 3.5 and 4, no platform reason on Home._
  - [x] Given a backlog game is both Horror and Platform, and the person's horror ratings average 4.5 stars while their platform ratings average 4 stars, when that game is the taste suggestion, then its reason reads "You rate Horror games highly". _Verified: a game in both categories reads 'You rate Horror games highly'._
  - [x] Given a person they follow with a public profile started playing a game in the person's backlog 10 days ago, and no other followed-person activity exists, when the person opens Home, then one suggestion is that game with the reason "{that person's name} is playing this". _Verified: card reads 'Alex is playing this' (docs/screenshots/032-suggestions-from-owned-backlog-home-three-suggestions-390.png)._
  - [x] Given a person they follow with a public profile marked a game in the person's backlog Done 20 days ago, and no other followed-person activity exists, when the person opens Home, then that suggestion reads "{that person's name} played this", with no rating, no "finished" or "let go", and no mention of ownership. _Verified: card text is 'Alex played this' and the length only; the followed person's entry was rated, let go and not owned._
  - [x] Given the only followed-person activity on a backlog game happened 120 days ago, when the person opens Home, then no followed-person suggestion appears for it. _Verified: activity 120 days old, no suggestion._
  - [x] Given a person they follow has a private profile and is playing a game in the person's backlog, when the person opens Home, then no suggestion mentions that person. _Verified: a private followed person's name appears nowhere on Home._
  - [x] Given the person's evening is 105 minutes and the only short game in their backlog takes 3 hours to the credits, when they open Home and a taste or followed-person suggestion also exists, then the short-game suggestion is that game with the reason "A short one: about 2 evenings". _Verified: 3 hours at 105 minutes reads 'A short one: about 2 evenings'._
  - [x] Given a backlog game with no known length is the taste suggestion, when the person looks at it, then no length and no "unknown" label appear under it. _Verified: the card has only the reason line (docs/screenshots/032-suggestions-from-owned-backlog-nothing-playing-390.png)._
  - [x] Given qualifying games exist for all three kinds and no game qualifies for more than one kind, when the person opens Home, then the section shows three suggestions in the order taste, followed person, short game, each with a different reason. _Verified: taste, followed person, short game, in that order with three different reasons (docs/screenshots/032-suggestions-from-owned-backlog-home-three-suggestions-390.png)._
  - [x] Given the only short game in the backlog is also the taste suggestion, when the person opens Home, then it appears once, as the taste suggestion, and there is no short-game suggestion. _Verified: one card, as the taste suggestion, with its length on its own line._
  - [x] Given no followed person qualifies and taste and short-game suggestions exist, when the person opens Home, then the section shows two suggestions and neither mentions a followed person. _Verified: two cards, neither naming a person._

#### 2.4 When the section appears

- The section appears only when at least one **taste** or **followed-person** suggestion exists. A short-game suggestion is never shown on its own: SavePoint doesn't yet know enough about the person, so nothing is suggested.
- When the section is hidden, Home shows **nothing in its place**: no heading, no empty message, no prompt to rate more games.

- **Acceptance Criteria:**
  - [x] Given a new person who has rated no games and follows no one, when they open Home, then there is no suggestions section and no message about suggestions. _Verified: no section and no text about suggestions (docs/screenshots/032-suggestions-from-owned-backlog-new-person-no-section-390.png)._
  - [x] Given a person with no taste or followed-person suggestion but with a short game in their backlog, when they open Home, then there is no suggestions section. _Verified: only a short game in the backlog, no section._
  - [x] Given a person has rated two horror games 5 stars each, has an owned, released Want horror game outside Up Next, and sees no suggestions section, when they rate a third horror game 4.5 stars and open Home the next day, then the suggestions section appears with "You rate Horror games highly". _Verified: third rating of 4.5 set on the game page, section shown the next device day._
  - [x] Given a person whose backlog is empty, when they open Home, then there is no suggestions section. _Verified: empty backlog with a highly rated genre, no section._

#### 2.5 How suggestions change over time

- **Chosen once a day.** The suggestions are chosen the first time the person opens Home each day. They stay the same for the rest of the day, however often Home is opened. If the section is hidden at that first visit, it stays hidden until the next day. Changes during the day only remove and replace suggestions, as described below.
- **Taking turns.** Within each kind, the qualifying game that has gone longest without being shown as that kind's suggestion is chosen next. Games never shown for that kind come first, oldest-added to the library first. A game uses its turn only on a day it is actually shown. A day the person doesn't open Home uses no turns. A game hidden with "Not now" is skipped while hidden, then rejoins in its usual place.
- **Leaving immediately.** A suggestion leaves the section as soon as either of these happens, from Home or anywhere else:
  - the game stops being eligible (2.2): the person starts it, puts it in Up Next, marks it Done, marks it not owned, or removes it from the library;
  - its reason stops being true: the followed person makes their profile private, is unfollowed, or moves the game back to Want; the person's ratings no longer rate that genre highly; or a change to the evening setting makes the game longer than short.
- **Replacement.** When a suggestion leaves, the next game in that kind's turn order takes its place, if there is one. If not, the section shows one fewer suggestion. If no taste or followed-person suggestion remains, the section disappears. A replacement uses up its turn.

- **Acceptance Criteria:**
  - [x] Given the person saw three suggestions this morning, when they open Home again this evening without having changed anything, then the same three suggestions appear in the same order. _Verified: same three titles in the same order after reopening Home._
  - [x] Given at least two games qualify for each kind, when the person opens Home on two consecutive days, then each kind shows a different game on the second day than on the first. _Verified: all three kinds showed a different game on the next device day._
  - [x] Given exactly three backlog games qualify as short games, none of them qualifies for taste or followed person, and a taste suggestion exists every day, when the person opens Home on three consecutive days, then each of the three is the short-game suggestion exactly once. _Verified: over three device days the short suggestion was Short A, Short B, Short C._
  - [x] Given the person opened Home on Monday and not on Tuesday, when they open Home on Wednesday, then each kind shows the game that would have been shown on Tuesday. _Verified: two identical accounts: the one that skipped the middle day saw on day 3 what the other saw on day 2._
  - [x] Given a game is suggested on Home, when the person marks it "I don't own it yet" from the library and returns to Home, then that game is no longer suggested. _Verified: marked from the library card menu, gone when Home was reopened._
  - [x] Given a taste suggestion is shown and another game qualifies for taste, when the person starts the suggested game from its game page and returns to Home, then the other game is now the taste suggestion. _Verified: started from its game page, the other horror game took its place._
  - [x] Given a followed-person suggestion names someone, when that person makes their profile private and the person reopens Home the same day, then no suggestion mentions them. _Verified: the followed person turned off Public profile in Settings, no mention of them on the same day._
  - [x] Given a person had no suggestions section when they first opened Home today, when they rate games during the day so that a genre becomes highly rated and reopen Home the same day, then there is still no suggestions section. _Verified: third rating set mid-day, no section on reopening Home the same day._

#### 2.6 What the person can do with a suggestion

Each suggestion offers three actions. Tapping its cover or title opens the game's page.

- **Put in Up Next**
  - Adds the game to the end of Up Next, exactly as "Put in Up Next" does elsewhere. The game leaves the suggestions (2.5) and appears on the Up Next shelf.
  - If Up Next already holds 5 games, the game is not added. The person sees the existing message "Up Next holds 5 games. Remove one to add this.", and the suggestion stays.
- **Start playing**
  - Changes the game to Playing, exactly as "Start playing" does elsewhere, and shows the Undo message. The game leaves the suggestions and appears where Playing games appear on Home.
  - If the person taps **Undo**, the game returns to Want and goes back to its old place in the section, and any game that replaced it leaves the section again.
  - Starting a game from a suggestion behaves like starting it anywhere else. No extra question is asked about how many games are already Playing. The soft "put one aside?" question for Playing games is a separate piece of work (see Out-of-Scope).
- **Not now**
  - Hides the game from suggestions for **14 days** and changes nothing else about it: not its status, its Up Next position or its ownership. A game hidden on day 1 can be suggested again from day 15.
  - The suggestion leaves the section immediately, and another game may replace it (2.5).
  - The Undo message reads "**Hidden for 2 weeks**". It still appears if the section disappears because of the hiding.
  - If the person taps **Undo**, the game goes back to its old place, any game that replaced it leaves the section again, and the section reappears if it had disappeared.

- **Acceptance Criteria:**
  - [x] Given Up Next holds 3 games, when the person taps "Put in Up Next" on a suggestion, then the game appears fourth on the Up Next shelf and is no longer among the suggestions. _Verified: fourth on the shelf, and the other taste game replaced it (docs/screenshots/032-suggestions-from-owned-backlog-put-in-up-next-fourth-390.png)._
  - [x] Given Up Next holds 5 games, when the person taps "Put in Up Next" on a suggestion, then they see "Up Next holds 5 games. Remove one to add this." and the suggestion stays in the section. _Verified: the message shows, the card stays and the game is not queued (docs/screenshots/032-suggestions-from-owned-backlog-up-next-full-390.png)._
  - [x] When the person taps "Start playing" on a suggestion, then the game becomes Playing, leaves the suggestions, and the Undo message appears. _Verified: status is Playing, the card left and the message 'Amnesia: The Bunker is now Playing' offers Undo (docs/screenshots/032-suggestions-from-owned-backlog-start-playing-undo-390.png)._
  - [x] Given the person just started a game from a suggestion and another game replaced it, when they tap Undo, then the started game is Want again and back in its old place, and the replacement is gone from the section. _Verified: after Undo the game is Want and back in its place, the replacement gone._
  - [x] Given 3 games are already Playing, when the person taps "Start playing" on a suggestion, then the game becomes Playing and no extra question appears. _Verified: with 3 Playing games it started with no dialog._
  - [x] When the person taps "Not now" on a suggestion, then it leaves the section immediately and the Undo message "Hidden for 2 weeks" appears. _Verified: the card left in about 0.2 s and 'Hidden for 2 weeks' with Undo appeared (docs/screenshots/032-suggestions-from-owned-backlog-not-now-replaced-390.png)._
  - [x] Given the person tapped "Not now" on a game, when they open the library, then that game's status, Up Next position and ownership are unchanged. _Verified: the stored library entry is identical before and after; the library card still reads Want._
  - [x] Given the person tapped "Not now" on a taste suggestion and another game qualifies for taste, when they look at the section, then the other game has taken its place. _Verified: the other taste game took its place (docs/screenshots/032-suggestions-from-owned-backlog-not-now-replaced-390.png)._
  - [x] Given the only taste or followed-person suggestion is hidden with "Not now", when the person looks at Home, then the section is gone and the Undo message "Hidden for 2 weeks" is still visible. _Verified: the section is gone and the message is still on screen (docs/screenshots/032-suggestions-from-owned-backlog-not-now-section-gone-390.png)._
  - [x] Given the person tapped "Not now" on a game 13 days ago, when they open Home, then that game is not among the suggestions. _Verified: hidden through the UI, then the stored dates moved back 13 days: not suggested._
  - [x] Given the person tapped "Not now" on the only taste-qualifying game 14 days ago, and it still qualifies, when they open Home, then it is the taste suggestion. _Verified: same entry moved back 14 days: the taste suggestion again._
  - [x] Given the person tapped "Not now" and then Undo, when they look at the section, then the game is back in its old place. _Verified: back in its old place after Undo._
  - [x] When the person taps a suggestion's cover or title, then the game's page opens. _Verified: title and cover each opened /games/amnesia-the-bunker._

#### 2.7 SavePoint knows every game's genres

- For taste suggestions to work, SavePoint keeps the genres of every game in every library, from the game catalogue. This includes games added before this change, and games added by the Steam sync's "Also add all games" option whose pages have never been opened.
- Nothing changes in how genres are shown on a game's page.
- A game the game catalogue lists with no genres can't be a taste suggestion. It can still be suggested for another reason.

- **Acceptance Criteria:**
  - [x] Given the person rates horror games highly, and their only horror game in the backlog was added by the Steam sync's "Also add all games" option and its page has never been opened, when they open Home, then that game is the taste suggestion with "You rate Horror games highly". _Verified: synced with 'Also add all games' on an isolated copy with stubbed Steam and IGDB answers, page never opened (docs/screenshots/032-suggestions-from-owned-backlog-steam-synced-game-390.png)._
  - [x] Given the person rates horror games highly and has no horror game in their backlog, when they add a released horror game they own and open Home the next day, then that game is the taste suggestion. _Verified: Mouthwashing added through Add game with live IGDB data, the taste suggestion the next device day (docs/screenshots/032-suggestions-from-owned-backlog-added-game-next-day-390.png)._
  - [x] Given a backlog game the game catalogue lists with no genres, when the person opens Home, then it never appears with a "You rate … games highly" reason. _Verified: no section while it was the only candidate; suggested only as 'Alex is playing this' once a followed person played it._

---

## 3. Scope and Boundaries

### In-Scope

- A suggestions section on Home with up to three suggestions: taste (genres rated highly), followed person (playing or played in the last 90 days, public profiles only), and short game (3 evenings or less).
- Which games can be suggested (owned, released Want games not in Up Next).
- Showing the section only when there is a taste or followed-person suggestion.
- Choosing suggestions once a day, taking turns within each kind, and removing a suggestion as soon as its game or its reason stops qualifying.
- Actions on a suggestion: Put in Up Next, Start playing, Not now (hidden for 14 days), each with the app's usual Undo where it applies, and opening the game page.
- SavePoint keeping every game's genres, including games already in libraries.

### Out-of-Scope

- **Suggestions anywhere other than Home**, such as the library, game pages or the wishlist. This was the owner's decision.
- **Settings to turn individual reasons on or off**, such as "don't use people I follow". This was the owner's decision.
- **Urgency**, such as a game leaving a subscription soon. This needs subscription awareness, a later roadmap item. No "waiting a long time" reason replaces it.
- **Asking how much time the person has** ("tonight", "a weekend"). Length appears only as a reason.
- **Followed people's ratings or praise.** Ratings stay private, as before.
- **Suggesting games the person doesn't own or that aren't released**, including discovering games from a store or the game catalogue. This is a standing product rule.
- **AI-written or free-text recommendations.** This is a standing product non-goal.
- **Marking a game "Let go" or permanently hiding it from a suggestion.** Only "Not now" is offered. Letting a game go stays available from the game itself.
- **The soft limit on Playing games** (asking "put one aside?" when starting a fourth game). It will be specified separately and then apply everywhere a game can be started.
- Any change to the "Continue …?" question, the Up Next shelf, "Also playing", "Coming soon" or the counts line.

---

## Change Log

- 2026-12-04 — /awos:tech 032 (catalogue check) — The game catalogue has no "Roguelike" category: it is a free-form keyword, not a genre or theme. At the owner's choice, taste suggestions use the catalogue's genres **and** themes, and the term "Genre" now covers both. The examples changed from Roguelike to Horror (a theme); the behavior is otherwise unchanged.

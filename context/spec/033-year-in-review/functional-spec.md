# Functional Specification: Year in review

- **Topic:** Continue? gets a once-a-year look back at a person's play, in its own voice and look. The page shows the year's full stats, the year month by month, a few highlights, and what carries into the next year. Only the person themselves can see it. It opens in December and stays available every year after.
- **Status:** Draft
- **Author:** Nail Badiullin

---

## 1. Overview and Rationale (The "Why")

Other services close the year with a recap: Spotify Wrapped, Steam Replay, PlayStation Wrap-Up, and the year pages on Letterboxd and Backloggd. Continue? has nothing like it. A year of choosing, playing and writing about games ends with nothing to look back on, and no page says "this was your year".

This feature has two purposes:

- **A seasonal moment.** A December ritual in Continue?'s own look: cover-tinted surfaces, lengths in evenings, and the "Continue …?" question. It should feel like the app, not a copy of Spotify or Steam.
- **Remembering what the year gave you.** The product counts "finished or dropped games carry a note the author returns to read" as a measure of success. The year in review is where those notes come back.

The page shows the person's **full stats** for the year:

- games played
- time played
- games started
- games done
- notes written
- Steam activity

Below the stats come the year as a journey, month by month, then a few highlights, and finally a closing "Continue into next year?" section.

**This changes the product's rules.** The product definition currently says that games finished per year are "never displayed" and that year-in-review counters are not pursued. The roadmap archives "Year-in-Review / Wrapped". On 2026-12-07 the owner decided that the year in review is the one place where full stats appear. It is private to its owner and never compares the person with other players. Those documents are updated as part of this work (section 3).

**Steam.** Many games live on Steam, so the recap also counts what Steam knows: games played there that year, and achievements unlocked that year. Steam does not report hours for a given year. From this feature's release, Continue? therefore notes down every game's Steam hours at each sync, so it can count Steam time per year.

**Success looks like:**

- In December, any signed-in person can open their year in review from Home in one tap.
- The person can check every figure on the page against their own library, notes and Steam account. Every figure is either exact or explained on the page.
- A year's recap opened in a later year shows the same content it showed at the end of that year.

---

## 2. Functional Requirements (The "What")

### 2.0 Definitions used in this specification

- **Statuses:** a game in the library is **Want** (not started), **Playing** or **Done**. A game can go straight from Want to Done.
- **Ending:** a private word on a Done game, **Finished** or **Let go**, that only its owner sees. The person chooses it in the short follow-up after marking a game Done, or skips it. It can be changed later.
- **Play:** one stretch of a game being in Playing, from when it was started to when it left Playing.
- **Note:** a free-text entry the person writes about a game, with or without time. A note's date is the moment it was written. A **"what stayed with you" note** is one written in answer to the Done prompt "What stayed with you?".
- **Session:** a note saved with time, using the existing "Log time" sheet. A session's time is the time entered with it.
- **Up Next:** the person's ordered queue of up to 5 games to play soon.
- **Home question:** the existing "Continue [title]?" question at the top of Home. When several games are Playing, it asks about the one with the most recent activity.
- **Evening:** the person's usual evening of play. It is 1.75 hours unless they set another length with the existing evening-length setting in Settings. To turn hours into evenings, divide the hours by the evening length and round to the nearest whole number, with halves rounding up. The result reads as follows:
  - "Less than an evening" when it rounds to zero;
  - "One evening" for one;
  - "About N evenings" otherwise.
- **Hours** follow the app's usual format: whole hours or one decimal ("6 h", "4.5 h").
- **Cover tint:** a soft background color in the main hue of a game's cover art, as already used on Home and the game page.
- **Steam sync:** the existing action in which the person brings in their Steam games. It runs only when the person starts it.
- **Steam game details:** a Steam privacy setting. When it is private, Steam does not tell other apps what the person played.
- **Release:** the day this feature becomes available in Continue?.
- **Recap year:** one calendar year, January 1 to December 31. Days start and end at midnight in the time zone of the device the person is using at the time.
- **Year in review (recap):** the page this specification defines. A person has one for each recap year from 2026 on in which their account existed before the year ended (someone who signs up on December 15 still gets that year's recap). A recap exists even when the year had no activity (2.4 describes that case).
- **Activity:** any of these events for a game during a recap year:
  - it entered Playing;
  - a note was written for it, with or without time;
  - it was marked Done;
  - Steam recorded it as played (2.9);
  - Steam hours for it were counted (2.9);
  - a Steam achievement was unlocked in it (2.9).

  Each event has a date. A play that simply continues does not create activity by itself.
- **Played in a year:** a game counts as played in a recap year when at least one of these is true:
  - one of its plays falls at least partly inside the year, including a play that began in an earlier year;
  - a session for it was written that year;
  - Steam recorded it as played that year (2.9).

  A game that went straight from Want to Done without a session is done in the year (below) but not played in it.
- **Done in a year:** the game was marked Done during the recap year and was still Done when the recap was last updated. It counts once even if marked Done more than once that year. Its ending is the one it carried when the recap was last updated. Its **Done month** is the month in which it was last marked Done.
- **Open recap:** the current year's recap from December 1 to December 31. It updates as the person plays.
- **Closed recap:** a past year's recap. It no longer changes (2.10).

### 2.1 When a year in review is available

A recap year's year in review becomes available on December 1 of that year and stays available from then on. The first recap year is 2026.

- From December 1 to December 31 the recap is **open**. It reflects everything up to the moment the person opens it.
- From January 1 of the next year the recap is **closed** (2.10).
- Before December 1, the current year has no recap. Neither do future years or years before 2026. Opening the page address of any of those shows the app's usual "Page not found" screen.

**Acceptance Criteria:**

- [ ] Given today is December 1, 2026, when the person opens Home, then they can open their 2026 year in review from the year in review card.
- [ ] Given today is November 30, 2027, when the person opens their Profile's Year in review link, then the 2026 recap opens and its year switcher shows no 2027.
- [ ] Given the person has the 2026 recap open, when they change the year in the browser's page address to 2025, then they see the app's usual "Page not found" screen.
- [ ] Given today is November 30, 2027, when the person changes the year in a recap's page address to 2027, then they see the app's usual "Page not found" screen.
- [ ] Given the person's device is set to their local time zone, when they write a session at 23:30 on December 31, 2026 and open the 2026 recap, then that session's time is included in 2026.
- [ ] Given the recap is open, when the person logs 2 hours for a game and then reopens the year in review, then the 2 hours are included in the year's time played.

### 2.2 Where the person finds it

- **The Home card.**
  - From December 1, Home shows a year in review card to every signed-in person until they first open that year's recap. It sits above the Home question.
  - The card shows the title "Your [year] in review" and the button **Open**.
  - The card takes the cover tint of the Most evenings game (2.7). When no game has time, it shows the plain card surface.
- **After the first open.** Continue? remembers that the person has opened this year's recap. From then on, Home shows a smaller one-line link, "Your [year] in review", in place of the card.
- **When the year ends.** The Home card and the Home link both disappear at the end of December 31, whether or not the recap was opened.
- **The Profile link.**
  - The person's own Profile shows one **Year in review** link whenever they have a recap to list. Before December 2026 there is none.
  - A recap is listed when it is closed. The current year's open recap is listed once the person has opened it.
  - The link opens the newest listed recap. The other listed years are reached with the year switcher on the page (2.4).

**Acceptance Criteria:**

- [ ] Given it is December 1 and the person has not opened this year's recap, when they open Home, then they see the year in review card above the Home question.
- [ ] Given the year in review card is showing, when the person taps **Open**, then the year in review page opens.
- [ ] Given the person has opened this year's recap once, when they return to Home, then the card is replaced by a one-line "Your [year] in review" link.
- [ ] Given it is December 2026 and the person has not opened their 2026 recap, when they open their own Profile, then no Year in review link is shown.
- [ ] Given it is December 2026 and the person has opened their 2026 recap once, when they tap the Year in review link on their own Profile, then the 2026 recap opens.
- [ ] Given it is January 2, 2027 and the person never opened their 2026 recap, when they open Home, then no year in review card or link is shown.
- [ ] Given it is January 2, 2027 and the person never opened their 2026 recap, when they tap the Year in review link on their own Profile, then the 2026 recap opens.
- [ ] Given it is December 2027 and the person has opened their 2027 recap, when they tap the Year in review link on their Profile, then the 2027 recap opens and its year switcher offers 2026.

### 2.3 Only the owner can see it

The year in review is private to its owner, even when their Profile is public.

**Acceptance Criteria:**

- [ ] Given Person B has a public Profile and has opened their recap, when Person A views Person B's Profile, then Person A sees no year in review link or card for Person B.
- [ ] Given Person A has copied the page address of their own recap, when Person B, signed in as themselves, opens that address, then Person B sees the app's usual "Page not found" screen.
- [ ] Given Person A has copied the page address of their own recap, when Person A signs out and opens that address, then they are asked to sign in.
- [ ] Given a signed-out visitor was asked to sign in at Person A's recap address, when they sign in as Person A, then Person A's recap opens.
- [ ] Given a signed-out visitor was asked to sign in at Person A's recap address, when they sign in as Person B, then they see the app's usual "Page not found" screen.

### 2.4 The page

The year in review is one scrolling page. It has no slides, no auto-advance and no autoplaying motion. It works in both layouts (phone and desktop) and in Light and Dark. All text meets the standard accessibility contrast level, WCAG AA.

From top to bottom:

1. **Opening:** the year in large type ("2026") with the line "Your year in review". The opening takes the cover tint of the Most evenings game (2.7). When no game has time, it uses the plain page surface.
2. **Year switcher:** a short row of the person's listed recap years. Choosing one shows that year's recap. It appears only when more than one year is listed.
3. **The year in numbers** (2.5)
4. **The year, month by month** (2.6)
5. **Highlights** (2.7), led by the game of the year (2.12)
6. **Continue into [next year]?** (2.8)
7. **The note on what's counted** (2.11)

Every section, and every item inside it, appears only when there is material for it. Nothing is ever shown as zero.

**A year with no activity.** When the year had no activity (2.0) and no game was played in it, the page shows:

- the opening;
- the year switcher, when more than one year is listed;
- the message "Nothing here yet for [year]. Your year in review fills in as you play." when the recap is open, or "Nothing was recorded for [year]." when it is closed;
- the closing section (2.8), when it has material.

Nothing else is shown.

**Acceptance Criteria:**

- [ ] When the person opens their year in review on a phone, then the sections that have material appear in the order listed above in one vertical scroll, and nothing moves or advances unless the person scrolls or taps.
- [ ] Given the person's device asks for reduced motion, when the page opens, then no animation plays.
- [ ] Given the 2027 recap is open on screen and 2026 is also listed, when the person chooses 2026 in the year switcher, then the 2026 recap is shown.
- [ ] Given only the 2026 recap is listed, when the person opens it, then no year switcher is shown.
- [ ] Given the recap is open, the year had no activity, nothing is Playing and Up Next is empty, when the person opens it, then they see only the opening and the message "Nothing here yet for [year]. Your year in review fills in as you play."
- [ ] Given a closed recap year had no activity, when the person opens it, then they see the opening, the message "Nothing was recorded for [year].", and no numbers, months, highlights or note on what's counted.
- [ ] Given the only activity in the year was marking one game Done straight from Want, when the person opens the recap, then they see the year in numbers with "1 done" and no empty-year message.

### 2.5 The year in numbers

A short set of figures for the recap year, each with a one-line label. A figure appears only when it is above zero.

| Figure | What it counts | Example label |
|---|---|---|
| **Games played** | Games played in the year (2.0), including Steam games outside the library (2.9) | "14 games played" |
| **Time played** | Session time from sessions written that year, plus Steam hours counted for that year (2.9), in hours and evenings | "62 h · About 35 evenings" |
| **Games started** | Games that entered Playing during the year | "9 started" |
| **Games done** | Games done in the year, whatever their ending | "7 done" |
| **Notes written** | Notes written that year, with or without time | "23 notes" |
| **Achievements** | Steam achievements unlocked that year (2.9) | "41 achievements on Steam" |
| **Busiest month** | The month with the most time played, counting session time and Steam hours. When months tie, the earlier one wins. | "Busiest month: March" |

- The Finished and Let go endings are never counted or totalled, here or anywhere, which keeps spec 026's promise. A game's own ending appears only on its row in the month-by-month section (2.6), and only to its owner.
- No figure is compared with other players, friends or the community. There are no medians, no shares of players and no rankings.
- Games added to the library are not counted, because a Steam sync can add a whole library in one day.

**Acceptance Criteria:**

- [ ] Given in 2026 the person wrote 3 sessions of 1 h, 2 h and 30 min and Steam counted no hours, when they open the 2026 recap, then the time played reads "3.5 h · About 2 evenings".
- [ ] Given the person's evening length is 3 hours and they logged 9 hours in the year, when they open the recap, then the time played reads "9 h · About 3 evenings".
- [ ] Given the evening length is 1.75 hours and the person logged 30 minutes in the year, when they open the recap, then the time played reads "0.5 h · Less than an evening".
- [ ] Given the person marked 4 games Done in the year (2 Finished, 1 Let go, 1 without an ending), when they open the recap, then the games done figure reads "4 done".
- [ ] Given the person marked games Done with Finished and Let go endings in the year, when they read the whole recap, then no number of finished or let-go games appears anywhere on the page.
- [ ] Given a game was marked Done in March, moved back to Playing in May, and stayed Playing until the recap was opened, when the person opens the recap, then that game is not counted in games done.
- [ ] Given a game was marked Done (Let go) in March, moved back to Playing in May, and marked Done (Finished) in June, when the person opens the recap, then it counts once in games done and shows "Done — Finished" under June only.
- [ ] Given no game was marked Done during the year, when the person opens the recap, then no games done figure is shown.
- [ ] Given March and April each had 10 hours of time played and no month had more, when the person opens the recap, then the busiest month reads "Busiest month: March".
- [ ] When the person reads the year in numbers, then no figure mentions other players, a median, a share of players or a rank.
- [ ] Given the person added 20 games to their library during the year, when they read the year in numbers, then no figure counts games added.

### 2.6 The year, month by month

The year as a journey: one block per month that had activity, January first. Months without activity are left out.

- **Each game row.** Inside a month, each game with activity that month is a row on its cover tint. The row shows the cover, the title, and one line of what happened that month. The line is built from these parts, in this order, separated by " · ":
  - "Started": the game entered Playing that month.
  - "N sessions · X h": the sessions written that month and their time.
  - "X h on Steam": Steam hours counted that month (2.9).
  - "Played on Steam": Steam recorded the game as played that month (2.9).
  - "N achievements": Steam achievements unlocked that month (2.9).
  - "Done — Finished", "Done — Let go" or "Done": shown in the game's Done month (2.0) only, with the ending it carries.
- **Games carried over.** A game whose play began in an earlier year and was still going on January 1 also appears in January, with the line "Still playing from [previous year]". This is added to any January activity it had.
- **Notes.** Below the line, the row shows the notes written for that game that month, newest first. Each note shows its date and its first 3 lines. **Read more** opens the full note in place.
- **Repeats.** A game appears in every month it had activity.
- **Links.** Tapping the cover or title opens the game's page. Steam games outside the library carry the label "on Steam" and have no link (2.9).

**Acceptance Criteria:**

- [ ] Given the person started a game on March 3 and marked it Done (Finished) on April 20, when they open the recap, then the game appears under March with "Started" and under April with "Done — Finished".
- [ ] Given a game was Playing since November 2025 and the person wrote one session for it in February 2026, when they open the 2026 recap, then it appears under January with "Still playing from 2025" and under February with "1 session · [its time]".
- [ ] Given no activity happened in July, when the person opens the recap, then no July block is shown.
- [ ] Given the person wrote two notes for a game in May, when they open the recap, then both notes appear under that game in May, newest first, each with its date.
- [ ] Given a note is longer than 3 lines, when the person taps **Read more**, then the full note is shown in place.
- [ ] Given a library game appears under a month, when the person taps its title, then its game page opens.

### 2.7 Highlights

A few highlight cards, each on the cover tint of its game. A card appears only when it has material.

- **First game of the year:** the game with the earliest-dated activity in the year. A carried-over play does not count; only an activity event does. It reads "Your year began with [title]".
- **Last game of the year:** the game with the latest-dated activity in the year. It reads "And ended with [title]" in a closed recap, and "Most recently: [title]" in an open one.
- **Most evenings:** the game with the most time played in the year (session time plus Steam hours). It reads "[title] — About N evenings". When games tie, the one with the earlier first activity wins.
- **What stayed with you:** up to 3 "what stayed with you" notes written in the year, newest first. Each shows its game's cover and the first 3 lines of the note.

**Acceptance Criteria:**

- [ ] Given the person's earliest activity in 2026 was a session for Game A on January 4, when they open the 2026 recap, then the first highlight reads "Your year began with Game A".
- [ ] Given Game B was Playing from 2025 into 2026 and Game A had a session on January 4, 2026 as the earliest activity, when the person opens the 2026 recap, then the first highlight still names Game A.
- [ ] Given Game A (first activity in February) and Game B (first activity in May) share the most time played, when the person opens the recap, then the Most evenings card shows Game A.
- [ ] Given the person wrote 5 "what stayed with you" notes in the year, when they open the recap, then the 3 newest are shown.

### 2.8 Continue into next year?

The closing section bridges the recap back into choosing, in the "Continue …?" voice.

- **In an open recap:**
  - The question names the game the Home question would ask about. When nothing is Playing, it names the first Up Next game. It reads "Continue [title] in [next year]?", sits on that game's cover tint, and links to its game page.
  - Below the question are the remaining Playing games, most recent activity first, then the Up Next queue in its order. They show as small covers that link to their game pages. The game named in the question is not repeated.
- **In a closed recap:** the section shows what was Playing and in Up Next at the end of December 31, in the same order. Its title is "Carried into [next year]", with no question.
- When nothing is Playing and Up Next is empty, the section is left out.

**Acceptance Criteria:**

- [ ] Given it is December 2026, the person has one game Playing (Game P), and Up Next holds Game Q and Game R, when they open the recap, then the closing section reads "Continue Game P in 2027?" and shows Game Q and Game R below it.
- [ ] Given nothing is Playing and Up Next holds Game Q then Game R, when the person opens the recap, then the question reads "Continue Game Q in 2027?" and only Game R is shown below it.
- [ ] Given it is March 2027 and Game P was Playing at the end of December 31, 2026, when the person opens the 2026 recap, then the closing section is titled "Carried into 2027" and lists Game P, with no question.
- [ ] Given nothing is Playing and Up Next is empty, when the person opens the recap, then the closing section is not shown.

### 2.9 Steam

When the person has connected Steam, the recap also counts what Steam can tell about the year. Steam information reaches Continue? only through Steam syncs.

- **What each sync records.** From release onward, every Steam sync records, for every Steam game:
  - its last-played date;
  - its all-time Steam hours;
  - its achievements with their unlock dates;
  - whether the person's Steam game details are public.

  Achievements are recorded only when game details are public.
- **Played on Steam.**
  - A Steam game counts as played in a recap year when any recorded last-played date for it falls in that year.
  - Continue? keeps every last-played date it has recorded, so a later session no longer erases an earlier year.
  - The month of that date is when "Played on Steam" appears in the month-by-month section.
- **Steam hours.**
  - At each sync, the increase in a game's all-time hours since the previous sync counts toward the date of that sync, both its year and its month.
  - A game the person had at the previous recorded sync starts from that sync's hours.
  - A game that was missing at the previous recorded sync, such as a new purchase, starts from zero.
  - At the first recorded sync after release, nothing is counted, because there is nothing to compare with.
  - So hours played in December but synced in January count toward January of the new year.
- **Achievements.**
  - Achievements count by their unlock date: year and month.
  - When game details were private at the latest sync of the year, the achievements figure is left out. The note on what's counted (2.11) then says: "Achievements aren't shown because your Steam game details are private."
- **Activity dated in a closed year.** A last-played date or an achievement dated in a year whose recap is already closed is not added to that recap. It is not counted in any other year either. The note on what's counted suggests syncing Steam before the year ends.
- **Logged time and Steam hours.** Session time and Steam hours are added together. Continue? does not try to match a session to Steam play. The note on what's counted says so.
- **Steam games outside the library.** Steam games played in the year that are not in the library still count in games played, time played and achievements. They appear in the month-by-month section labelled "on Steam", with no link, and are not added to the library.
- **Disconnecting Steam.** When the person disconnects Steam, Steam figures disappear from the open recap. Closed recaps keep them.
- Steam's own Replay figures are not used.
- When Steam is not connected, no Steam figures, labels or notes appear.

**Acceptance Criteria:**

- [ ] Given a library Steam game's last-played date is October 12, 2026, nothing else happened with it, and a sync ran after October 12 and before December 31, when the person opens the 2026 recap, then the game appears under October with "Played on Steam" and counts in games played.
- [ ] Given a sync on November 1, 2026 recorded 100 hours for a game and a sync on December 10, 2026 recorded 112 hours, when the person opens the 2026 recap, then the game shows "12 h on Steam" under December and those 12 hours count toward 2026's time played.
- [ ] Given a game was missing at a sync on November 1 and showed 5 hours at a sync on December 10, when the person opens the 2026 recap, then 5 hours count toward December 2026.
- [ ] Given a sync on November 20, 2026 recorded a game as last played on November 18, 2026, and the game was played again on February 3, 2027 and synced, when the person opens the 2026 recap, then the game still appears as played on Steam in November 2026.
- [ ] Given the person's Steam game details are public, they unlocked 5 achievements in a game on June 10, 2026, and a sync ran before December 31, 2026, when they open the 2026 recap, then June shows "5 achievements" for that game.
- [ ] Given the person's Steam game details were private at their latest 2026 sync, when they open the 2026 recap, then no achievements figure appears and the note on what's counted says achievements aren't shown because Steam game details are private.
- [ ] Given a Steam game that is not in the library was last played on September 5, 2026 and a sync ran before December 31, when the person opens the 2026 recap, then it appears under September labelled "on Steam" with no link, and it counts in games played.
- [ ] Given the person has never connected Steam, when they open the recap, then no Steam figure, label or note appears.
- [ ] Given the 2026 recap was closed with Steam figures in it, when the person disconnects Steam in 2027 and opens the 2026 recap, then the Steam figures are still shown.

### 2.10 A closed recap does not change

At the end of December 31, the year's recap is closed and its content is kept exactly as it was at that moment. The game of the year pick (2.12) is the only exception. After that, changes to games, statuses, endings, notes, the library or Steam do not alter it.

**Acceptance Criteria:**

- [ ] Given a game was done in 2026 and appeared in the 2026 recap, when the person moves it back to Playing in February 2027 and opens the 2026 recap, then the game still counts as done in 2026.
- [ ] Given a 2026 note appears in the 2026 recap, when the person edits that note in 2027 and opens the 2026 recap, then the recap still shows the note as it was at the end of 2026.
- [ ] Given a game appears in the 2026 recap, when the person removes it from their library in 2027 and opens the 2026 recap, then the game still appears in the 2026 recap.
- [ ] Given a Steam achievement was unlocked on December 30, 2026 and first synced on January 3, 2027, when the person opens the 2026 recap, then that achievement is not counted.

### 2.11 The note on what's counted

At the end of the page, a short plain note explains the figures. It shows when the year had any activity.

- "Games played" covers games you had Playing, wrote a session for, or played on Steam.
- "Time played" is the time you logged plus Steam hours recorded at your syncs, added together.
- When Steam is connected:
  - "Steam hours are counted from your first sync after the year in review arrived, at the date of each sync."
  - "Sync Steam before the year ends to include December."
- When game details were private at the latest sync: the achievements line from 2.9.
- For 2026 only: "Continue? began recording play dates and endings automatically in November 2026, so parts of your 2026 may be missing."

**Acceptance Criteria:**

- [ ] Given the 2026 recap has activity, when the person scrolls to the end of it, then they see the note on what's counted, including the line about November 2026.
- [ ] Given the 2027 recap has activity, when the person scrolls to the end of it, then the note on what's counted does not mention November 2026.
- [ ] Given the person has connected Steam and the year has activity, when they scroll to the end of the recap, then the note includes "Sync Steam before the year ends to include December."

### 2.12 Your game of the year

The person can pick one game as their game of the year. It is their own choice, shown first in the Highlights section.

- **Who can be picked.** Any game that appears in that year's month-by-month section (2.6), including Steam games outside the library.
- **Before a pick.** When the year has at least one such game, Highlights opens with a card "Pick your game of the year" and a **Pick** button. Tapping **Pick** opens a list of those games, in the order of their first activity in the year, each with cover and title. Choosing one saves the pick.
- **After a pick.** The card shows the game on its cover tint with the line "Your game of the year: [title]" and two actions, **Change** and **Remove**.
  - **Change** opens the same list.
  - **Remove** clears the pick, and the card returns to "Pick your game of the year".
- **When it can be made.** The pick can be made, changed or removed at any time while the recap is open, and also after it has closed. [NEEDS CLARIFICATION: assumed the pick stays editable after the year closes (the one exception to 2.10), since it is the person's own choice and Letterboxd and Backloggd allow picking in January; confirm, or lock it with the rest of the recap at the end of December 31.]
- **Privacy.** Like the rest of the recap, the pick is private to its owner.
- **No candidates.** When the year has no games in its month-by-month section, no game of the year card is shown.

**Acceptance Criteria:**

- [ ] Given the 2026 recap has games in its month-by-month section and no pick, when the person opens it, then Highlights starts with "Pick your game of the year" and a **Pick** button.
- [ ] Given the pick list is open, when the person chooses Game A, then the card reads "Your game of the year: Game A" on Game A's cover tint, with **Change** and **Remove**.
- [ ] Given Game A is the pick, when the person taps **Change** and chooses Game B, then the card reads "Your game of the year: Game B".
- [ ] Given Game A is the pick, when the person taps **Remove**, then the card returns to "Pick your game of the year".
- [ ] Given the pick list is open, when the person reads it, then it contains only games that appear in that year's month-by-month section.
- [ ] Given it is January 10, 2027 and the 2026 recap is closed with no pick, when the person picks Game A in the 2026 recap, then the 2026 recap shows "Your game of the year: Game A" from then on.
- [ ] Given the year has no games in its month-by-month section, when the person opens the recap, then no game of the year card is shown.

---

## 3. Scope and Boundaries

### In-Scope

- A year in review page for each recap year from 2026 on, private to its owner. It opens on December 1, updates until December 31, and is then kept unchanged.
- The page's sections: the year in numbers (full stats), the year month by month, highlights, "Continue into next year?", and the note on what's counted.
- Picking a game of the year (2.12).
- The Home card before the first open, the Home link after it, and the Profile's Year in review link.
- Steam: from release onward, each sync records last-played dates, all-time hours and achievements (when game details are public). Steam hours and achievements are counted per year and month from those records.
- Continue?'s look: cover tints, evenings, Light and Dark, phone and desktop.
- **Product documents.**
  - The product definition's anti-metric line ("games finished per year … never displayed") and its non-goal "year-in-review counters" are amended to say: "except in the person's own, private year in review".
  - The roadmap's archived "Year-in-Review / Wrapped" entry is ticked with a note pointing to this spec.

### Out-of-Scope

- Sharing: share images, public recap pages, posting to friends or social networks.
- Seeing anyone else's year in review, and recaps of friends.
- Comparisons with other players, friends or the community: medians, shares of players, rankings.
- Slides, auto-advancing stories, music or video.
- Recaps for years before 2026, and custom date ranges.
- Steam's own Replay figures, and data from other stores (PlayStation, Xbox, Nintendo).
- Reminders or messages outside the app (email, push notifications) when the recap opens.
- Editing or curating a recap by hand, apart from picking a game of the year (2.12).
- Changes to the evening-length setting, which already exists.
- Genres and themes of the year. Continue? does not yet keep genres for library games; they can follow once the suggestions spec (032) adds them.

---

## Change Log

_Dated amendments made after the spec was first written — typically by `/awos:spec` in Update Mode when a bug fix changed documented behavior. Each entry records the date, the source reference (bug id or fix description), and what behavior changed and why. Leave empty until the first amendment._

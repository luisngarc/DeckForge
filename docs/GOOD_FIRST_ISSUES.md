# First contributions

These five issue drafts can be published individually with the `good first issue` label.

### Add a third interface language

Start with the workspace, study view, editor and vault. Extend the existing language selector, persist the choice across reloads, and keep the accessible names in sync with visible controls. Check the longest translated deck title and a mobile study session at 390 px.

### Add an optional warm reading theme

Add a third set of CSS tokens and a Settings entry. Keep the four ratings distinguishable with text and test keyboard focus, code highlighting and cloze text on both sides of a card. Include screenshots of the desk and study stage.

### Support Vim navigation in the card browser

Add an opt-in preference for moving between results with J and K. Keep the focused card in view and return focus to it after editing. Typing into the search field must continue to work. Cover both the first and last row of a page.

### Summarize study activity by time of day

Add an hourly distribution to Statistics using existing review timestamps in the user's local time zone. Show the review count alongside each interval. Include an empty collection and a review that crosses UTC midnight in tests.

### Add a Quizlet text import preset

Extend the vault import flow to recognize tab-separated front and back fields pasted from a text export. Preview the resulting notes and require the user to select a destination deck before writing. Cover multiline content, blank rows and a second import of the same file.


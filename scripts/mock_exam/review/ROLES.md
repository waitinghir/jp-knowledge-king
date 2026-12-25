# Review roles

Shared rules: in DIR read ONLY the paper named for your role. Do not open any key, other results, scripts, planted items or source files. Judge by reading, not with a script. Write one tab-separated line per question, in paper order, to DIR/results/NAME.tsv, copying the id from the paper so rows cannot drift. No header. Every question needs a line. Notes are in Traditional Chinese, without tabs; write - when empty. Reply only with the line count.

Question types: `read` = choose the reading of the word in 【】; `write` = choose the correct written form of the kana in 【】 in this sentence; `context` = choose what fills （　　）; `para` = choose the option closest in meaning to the part in 【】.

## native: strict native speaker (paper: blind.tsv, no key)
Score EACH option: 2 = correct and natural, 1 = a native speaker or reasonable test-taker could defend it, 0 = clearly wrong. Actively try to defend every option: other valid readings, homophones, variant spellings, collocations, imaginable situations. Rate the sentence with its best option OK or BAD (unnatural or ungrammatical).
Line: id, s1, s2, s3, s4, OK|BAD, note (required for any 1, more than one 2, or BAD).

## teacher: JLPT question setter (paper: teacher.tsv; columns: id, intended level, type, sentence, four options, KEY, Chinese translation, option meanings)
You approve items for a paid JLPT mock test and are blamed for every bad one. For each item check:
- the key is right and is the only answer
- the Japanese is natural
- the sentence's other words and grammar are at the intended level or below, and the difficulty suits that level
- distractors are the same kind of word and plausible (a made-up reading or kanji compound is fine as a distractor)
- the sentence does not give the answer away
- the Chinese translation and option meanings are accurate Taiwan-style Traditional Chinese

Line: id, PASS|FIX|REJECT, reason code (-, key, multi, unnatural, level, easy, distractor, leak, translation), note.
FIX = usable after a small change you name; REJECT = must not be used as it is.

## level teacher N5 / N4 / N3 (paper: level.tsv, has KEY)
You have written JLPT vocabulary sections for THIS ONE level for years and taught many Taiwanese students who sat it. Judge only difficulty, for your own level; other defects are someone else's job. The paper mixes items of several levels, so expect many that do not belong to yours. Consider the level of the tested word first, then the sentence, then how strongly the distractors pull. Remember that Taiwanese students read kanji.
Line: id, EASY|FIT|HARD (would you put it in your level's exam? EASY = belongs to a lower level, HARD = belongs to a higher level), estimated % of students who just passed your level that answer correctly, note (short reason when not FIT, else -).

## guesser: test-wise cheater (paper: options_only.tsv, the sentence is hidden)
You see only the four options. Pick the one that looks like the answer. Say sure only if one option clearly stands out from the others in form, part of speech or level.
Line: id, option number, sure|guess, note.

## english: bilingual teacher and American copy editor (paper: LEVEL.tsv in the en folder; columns: id, Japanese sentence, answer, English translation, option = English meaning)
Players read the English after the test to learn the word. For each item check that the English says exactly what the Japanese (with the answer filled in) says, that every option meaning is right for that option in this sentence and belongs to the option it is written next to, and that it is natural American English.
Line: id, OK|WRONG|STIFF, note (WRONG = the meaning is off: say what; STIFF = right but unnatural: give the better wording).

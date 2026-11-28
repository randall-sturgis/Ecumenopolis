// Named people (§8.2). Owner: P3.
// NpcDef: { id, name, short, role, regardStart, palette, minor?, schedule: [{ days: [0..5] | 'all', from, to,
//   placeId, spot }], when (plain words for "usually here …"), lines: { default, low, warm, close, situations } }
// DESIGN: schedule hours are local to the place's light schedule (so the Overlook usher keeps sky hours).
// Spots are anchor ids in that place (hotspot or entry ids). `minor` people (the inspector, the usher)
// exist so their hotspots can use `talk:<id>`; they keep regard like anyone else.
//
// Lines: `default` can come up at any regard; `low` below 40; `warm` from 40; `close` from 60 (each tier
// also draws on the ones below it, except `low`). `situations` are keyed by a state test in sim/npcs.js
// (ill, cough, ragged, arrears, homeless, unemployed, clerk, duct, lantern, hungry, tired, debt, restday,
// skySeen, yeastSoon, yeastShock, waterCut, outbreak, nameDay, census, morning, evening, late) and win
// most of the time when they apply. A line in double quotes is speech; anything else is what you see.
// {first} is the player's first name.
import { NPCS as N } from '../config.js';

const WEEKDAYS = [0, 1, 2, 3, 4];

export const NPCS = {
  odile: {
    id: 'odile', name: 'Odile Marsk', short: 'Odile', role: 'Widowed neighbour, 4419-K', regardStart: N.regardStart, palette: '#8f6f8a',
    when: 'at her door, 17:00–21:00',
    schedule: [{ days: 'all', from: 17, to: 21, placeId: 'hive', spot: 'odileDoor' }],
    lines: {
      default: [
        '"You look like the shift chewed you. Sit a minute; the step is clean, I did it this morning."',
        '"My husband used to say the vent sings in B flat. It does not. It sings in whatever Benet was humming."',
        'Odile is threading a needle by the gallery light, one eye shut, with the patience of someone who has done it ten thousand times.',
        '"4421-K had a baby. Third one on this ring since Triday. They will need a bigger well."',
        '"I keep the door open in the evenings. Not for the air. For the company of the noise."',
      ],
      low: [
        '"Evening." She says it the way you set down a cup: carefully, not looking for more.',
        '"You\'re the one in 4417. You come in late and you shut the door softly. I approve."',
        '"If you want something mended, ask. If you want to talk, that\'s free, and worth about the same."',
      ],
      warm: [
        '"Give me that sleeve. No, give it. You will make it worse with a kit; I have seen your stitches."',
        '"Benet worked the Night shift thirty years. I still wake at six-thirty to tell him to come to bed."',
        '"There\'s tea. It is mostly hot water. The hot is the expensive part anyway."',
        '"You remind me of my son. He moved to Brackwater. He writes at Name-Day. That is what sons are for, apparently."',
      ],
      close: [
        '"If they ever seal your door, you knock on mine. I have a floor. It has had worse on it than you."',
        '"You are the only one on this ring who asks after me first. Don\'t make a habit of it; I will start expecting it."',
        '"I put your name down as my contact at the Registry. Somebody has to be. You don\'t have to do anything. Just exist."',
      ],
      situations: {
        ragged: ['"That tunic is holding together out of loyalty. Give it here; one credit and I\'ll make it decent."', 'She looks at your sleeve and says nothing, which is worse.'],
        cough: ['"Steam. Breathe steam. Here, over the kettle. No, closer. Benet swore by it, and he lived to sixty."'],
        arrears: ['"Hollis came by your door. I told him you\'re good for it. Are you good for it?"'],
        homeless: ['"Your door has the red seal on it. I took your picture card off the wall before they cleared it. It\'s here when you want it."'],
        tired: ['"Bed. Go to bed. I can hear you yawning through two walls."'],
        lantern: ['"Lantern Close! Don\'t forget the little people when you\'re up there breathing the good stuff."'],
        restday: ['"Restday. I mend on Restdays too. Needles don\'t know what day it is."'],
      },
    },
  },

  brannoch: {
    id: 'brannoch', name: 'Brannoch Tey', short: 'Brannoch', role: 'Cake seller, Tallow Row', regardStart: N.regardStart, palette: '#b0873e',
    when: 'at his stall, 05:00–20:00',
    schedule: [{ days: 'all', from: 5, to: 20, placeId: 'tallowRow', spot: 'brannoch' }],
    lines: {
      default: [
        '"Two cakes or the usual one?"',
        '"Yeast is yeast. Mine is just warmer."',
        '"My father had this stall. His father had the stall before it, two metres to the left. We have come up in the world."',
        'Brannoch slaps a tray of cakes onto the counter with the pride of a man presenting a newborn.',
        '"You know what the secret is? There is no secret. Get up at three. That\'s the secret."',
      ],
      low: [
        '"Cakes, one-fifty. Spiced, three. Conversation is extra and I\'m out of it before six."',
        '"Morning. Or whatever. Every hour is morning when you start at three."',
        '"Cash on the counter, cake in the hand. The Empire was built on less."',
      ],
      warm: [
        '"Saved you an end piece. The ends are the best. Don\'t tell the others; they think I eat them."',
        '"You look thin. Here — that one\'s cracked, I can\'t sell it. Go on."',
        '"Corvel says you sit with him. Good. He was good to my father when the stall burned."',
        '"If you ever want to learn the trade, it\'s three in the morning for forty years. Still interested?"',
      ],
      close: [
        '"Slate\'s open for you. Five credits, settles when you\'re paid. I don\'t do that for everyone. I do it for about three people."',
        '"Name a cake after you? No. But I thought about it, and that\'s something."',
        '"When I retire, this stall is going to my niece. If she doesn\'t want it, I\'m going to make you an offer you\'ll regret."',
      ],
      situations: {
        yeastSoon: ['He leans over the counter and lowers his voice. "Stock up today. Yeast goes up tomorrow. Don\'t ask me how I know. A supplier\'s cousin."'],
        yeastShock: ['"Two credits a cake and I\'m losing on every one. Blame somewhere far away. Everybody else does."', '"Yeast blight out past the rim of the world, and Tallow Row pays for it. That\'s the Empire for you: everything is connected and none of it is your fault."'],
        hungry: ['"You\'re looking at the trays the way my dog used to. Eat something. I don\'t care if it\'s mine. Eat."'],
        morning: ['"Fresh. Actually fresh. Not \'fresh\' like the kiosk says it."'],
        nameDay: ['"Name-Day! Cakes are the same price but I am smiling, which is a discount."'],
      },
    },
  },

  pell: {
    id: 'pell', name: 'Pell Avory', short: 'Pell', role: 'Noodle counter, Tallow Row', regardStart: N.regardStart, palette: '#c0563a',
    when: 'at the noodle counter, 11:00–23:00',
    schedule: [{ days: 'all', from: 11, to: 23, placeId: 'tallowRow', spot: 'pell' }],
    lines: {
      default: [
        '"Sit, sit. You have news or you want news?"',
        '"Someone on −64 got a Kessendine post. Imagine the collar on him. Like a cake in a box."',
        '"The broth has been going since before you were born. I add to it. I never empty it. Don\'t think about it too hard."',
        'Pell ladles, talks, takes a coin and gives change without once looking at any of the three.',
        '"Everybody comes to Pell\'s. Eventually. Even the steward. Especially the steward."',
      ],
      low: [
        '"New face. Well, old face, new to me. What\'ll it be?"',
        '"Bowls are four. Gossip\'s free but you have to sit down for it."',
        '"No table service if you smell like the sump, friend. Counter\'s fine."',
      ],
      warm: [
        '"You heard about Hollis and the population sign? He re-paints the last digit every Restday. By hand. I respect it."',
        '"Tobin owes me nine bowls. Tell him I said so. Tell him nicely; I want him to keep coming."',
        '"Wick says the Bureau of Ventilation is going to close a register on −58. Wick says a lot of things. Half are true. Which half is the game."',
        '"Restday night I run a little dice. Low stakes. High drama. You\'d fit in."',
      ],
      close: [
        '"Between us? The Exchange gets its postings the night before. I hear them at this counter before the board does."',
        '"If I ever go off-world I\'m leaving you the recipe. Not the broth. Nobody can take the broth. It lives here."',
        '"You are good company, you know that? Most people sit at my counter to be alone with other people."',
      ],
      situations: {
        ragged: ['"Love you, friend, but not at the tables like that. Counter. I\'ll bring it to you."'],
        unemployed: ['"Out of work? Report at the Exchange every day or the Registry calls you a vagrant. Then you\'re out of work and fined. Report."'],
        clerk: ['"Look at the collar on you! Sit up straight, you\'re advertising."'],
        restday: ['"Dice tonight. Bring a credit you\'re not attached to."'],
        census: ['"Census tonight. Be home by eight or they fine you ten. They fined me ten once for being here. Being here! Where else would I be?"'],
        outbreak: ['"Half the Row is coughing. Mask up. Eat hot things. That last part is just me selling noodles, but also it\'s true."'],
        late: ['"Last bowls. The broth gets better after ten. Nobody believes me. You\'ll see."'],
      },
    },
  },

  hollis: {
    id: 'hollis', name: 'Hollis Vane', short: 'Hollis', role: 'Steward, Hive 12', regardStart: N.regardStart, palette: '#55606e',
    when: 'at the steward\'s office, 08:00–20:00',
    schedule: [{ days: 'all', from: 8, to: 20, placeId: 'hive', spot: 'stewardOffice' }],
    lines: {
      default: [
        '"Rent is Restday noon. It was Restday noon last sixday too. It has been Restday noon for as long as there has been a Restday."',
        '"Thirty-eight thousand four hundred and sixteen. I keep the sign current. Somebody should know the number."',
        'Hollis is writing in a ledger with a stylus he has clearly owned for thirty years. He finishes the line before he looks up.',
        '"Arrears are paid here, at this window, in person. I do not do arrears by terminal. I like to see the face."',
        '"The lift columns are for Lantern Close and above. I don\'t make the grades. I only keep the doors."',
      ],
      low: [
        '"Name and cell?" He knows both. He asks anyway. It is a procedure.',
        '"Is this about rent, a complaint, or a complaint about rent?"',
        '"The office closes at twenty hundred. Not twenty-oh-five. I have been asked."',
      ],
      warm: [
        '"Your payments are regular. I notice regular. Regular is underrated."',
        '"If you\'re short, tell me before Restday, not after. Before is a conversation. After is paperwork."',
        '"4417-K had nine tenants before you. Two were good. You\'re running third."',
        '"I was born on Tallow Row. Lost a tooth on that bench. Don\'t ask Corvel about it."',
      ],
      close: [
        '"I can move your due time a day. Once a sixday. Don\'t make me regret liking you."',
        '"There is a Lantern Close vacancy coming up on −53. I am telling you because I would like a good tenant up there, and I would miss you down here, and those two things are both true."',
        '"Three births this sixday and a new tenant on −64, and four gone. Level again. I count you every time, you know. I count everyone."',
      ],
      situations: {
        arrears: ['"You are in arrears. I have written it down. Now we both know, and we can both do something about it."', '"The notice goes on the door at Duoday twenty hundred. I would rather not put it there. You would rather I didn\'t. We agree on so much."'],
        homeless: ['"Your things are in the hold. They are safe; I keep the key myself. Arrears, the fee, and fifteen for the hold. Then the door is yours again."'],
        restday: ['Hollis is up a stepladder with a rag and a tin of paint, polishing the population sign until the numbers shine.'],
        census: ['"Census tonight, twenty to twenty-two. Be home. I vouch for nobody who is not where the census expects them."'],
        lantern: ['"Lantern Close suits you. Don\'t get grand. You still owe me a polish."'],
      },
    },
  },

  gadd: {
    id: 'gadd', name: 'Gadd Ourey', short: 'Gadd', role: 'Foreman, Culture Works No. 3', regardStart: N.regardStart, palette: '#4d5b3c',
    when: 'at the works, weekdays 06:00–15:00',
    schedule: [{ days: WEEKDAYS, from: 6, to: 15, placeId: 'vatWorks', spot: 'foreman' }],
    lines: {
      default: [
        '"Your vat, your numbers. Keep them boring."',
        '"On time is early. Early is on time. Late is a conversation."',
        'The foreman is reading a column of pH figures with his lips moving, like a man saying grace.',
        '"Nine thousand six hundred tenders in this works. I know about four hundred names. Be one of them for the right reasons."',
        '"The culture doesn\'t care if you\'re tired. That\'s what I like about it. Honest."',
      ],
      low: [
        '"What."',
        '"If it\'s about pay, the office. If it\'s about the vat, me. If it\'s about your feelings, the canteen, after shift."',
        '"Mask on in the hall. I don\'t need two of you coughing on the same culture."',
      ],
      warm: [
        '"Steady work. I\'ve put it in the book. The book is the only thing upstairs reads."',
        '"There\'s Swing on the duct crew if you want it. More money, less air. I won\'t stop you. I won\'t recommend it either."',
        '"I was a tender twenty-two years before this desk. Vat 1,880. Still check on it when nobody\'s looking."',
        '"Overtime\'s for people I trust not to fall in a vat at hour ten. Keep it up and you\'re on the list."',
      ],
      close: [
        '"You want a letter for the Annex? I\'ll write you one. I\'ll even spell your name right. Means I\'ll lose you. Write it anyway."',
        '"Lead tender is a real thing. It\'s six more a shift and you get to shout at Tobin officially."',
        '"You remind me of me, before. Don\'t take that as a compliment. Take it as a warning."',
      ],
      situations: {
        ragged: ['"You look like you slept in a vat. Clean greys tomorrow or I dock you; I don\'t make the rule, I just enjoy it."'],
        tired: ['"Eyes open. A sleepy tender is a sour vat."'],
        cough: ['"Mask. Now. I\'ll not have the grey cough going down the line."'],
        clerk: ['"Ah, the Annex. Don\'t come back here dressed like that. The steam would kill the collar."'],
      },
    },
  },

  tobin: {
    id: 'tobin', name: 'Tobin Rusk', short: 'Tobin', role: 'Vat tender, your row', regardStart: N.regardStart, palette: '#6b7d8f',
    when: 'at the works on shift; on Tallow Row 18:00–21:00',
    schedule: [
      { days: WEEKDAYS, from: 6.5, to: 14.5, placeId: 'vatWorks', spot: 'tobin' },
      { days: 'all', from: 18, to: 21, placeId: 'tallowRow', spot: 'bench2' },
    ],
    lines: {
      default: [
        '"Duct crew pays fifty-six. Also cooks you. Choose."',
        '"Vat 2,215 burped at me again. Personal, I think."',
        '"You heard the Annex is taking clerks? Two thousand applicants. I applied. I\'m applicant two thousand and one."',
        'Tobin is eating a yeast cake in three bites, which is how he does everything: fast, and then regretting it.',
        '"My mother says I should have been a clerk. My mother says that about the Emperor too."',
      ],
      low: [
        '"Hey. 2,214, right? Next vat. We\'re neighbours, in the sense that matters."',
        '"Don\'t let Gadd see you yawn. He has a list. I\'m on it. Twice."',
        '"Shift\'s a shift. Eight hours of it and then it isn\'t."',
      ],
      warm: [
        '"If you\'re running late, I\'ll clock you. Once. Don\'t make it a habit, it\'s my habit."',
        '"Duct crew\'s posting on the board this sixday, I heard. Dask is a terror but he\'s fair. You\'d be good."',
        '"I owe Pell nine bowls. Don\'t tell him I know it\'s nine."',
        '"Took my sister to the Terraces. She cried at the lettuce. Seriously. Real lettuce."',
      ],
      close: [
        '"You\'re the only one on the row I\'d trust with my locker code. It\'s 0000. I trust you not to tell anyone."',
        '"When you get out of here — and you will — send a postcard. A real one. With a picture of a plant."',
        '"Remember that time with the souring vat? We stunk for a sixday. Best sixday."',
      ],
      situations: {
        unemployed: ['"They let you go? Idiots. Report every day, keep your registration up. I\'ll ask Gadd. Don\'t hold your breath. Actually, do; it\'s good for the lungs."'],
        duct: ['"Look at you, sump rat! How\'s the heat? Don\'t answer, I can see it on your face."'],
        clerk: ['"The collar! I knew you would. Well, I didn\'t. But I hoped, which is better."'],
        evening: ['"Off shift. Bench. Best two words on the Row."'],
      },
    },
  },

  amaryn: {
    id: 'amaryn', name: 'Sister Amaryn Coll', short: 'Sister Amaryn', role: 'Infirmary sister', regardStart: N.regardStart, palette: '#e0e4e8',
    when: 'at the infirmary, Primday–Quinday 08:00–20:00',
    schedule: [{ days: WEEKDAYS, from: 8, to: 20, placeId: 'infirmary', spot: 'amaryn' }],
    lines: {
      default: [
        '"Number? Then sit. Breathe while you wait; the air in here is free."',
        '"Have you been up to the Overlook? Go once. Then come back and tell me what colour it was."',
        'Sister Amaryn is writing three notes at once, in three hands, and somehow all of them are legible.',
        '"Water, food, sleep, air. Everything I do in here is just catching up on those four."',
        '"Four thousand eight hundred and eighty-two. That is not how many we have seen today. It is how many since the counter last broke."',
      ],
      low: [
        '"Wait your turn. Everyone here is the most urgent person in the room."',
        '"If you are bleeding, say so. If you are not, sit."',
        '"We close Restdays. Bodies do not, but the sisters do."',
      ],
      warm: [
        '"You again. You look better than last time. Not good. Better."',
        '"I went up to the Overlook once. It was raining. I stood there with my face against the glass like a child. I think about it every shift."',
        '"Purifier strips. Use them. I see the grey-tap fevers every day and they are all the same face."',
        '"Sit by the vent; it\'s the good one."',
      ],
      close: [
        '"Come to the side door. I\'ll see you between numbers. Don\'t tell the bench."',
        '"If you see the sky before I go up again, tell me if it was blue. I have decided I would like it blue."',
        '"You remind me why I do this. Mostly I do it because someone has to. With you I remember the other reason."',
      ],
      situations: {
        ill: ['"Let me look at you. Hm. Yes. Take a number and do not go anywhere."', '"You should not be at work like this. I will write you a chit; Ourey respects paper."'],
        cough: ['"That is the grey cough. Mask, steam, sleep, and a tonic if you can stretch to six. If you can\'t, come back and I\'ll treat it."'],
        ragged: ['"When did you last wash? I am not judging. I am asking because rashes start where washing stops."'],
        skySeen: ['"You went up! What colour was it? Don\'t say grey. Say grey if it was grey."'],
        outbreak: ['"The cough is going round. Two hundred numbers today and every one of them sounds the same."'],
      },
    },
  },

  corvel: {
    id: 'corvel', name: 'Corvel Anst', short: 'Corvel', role: 'Retired heat-sink stoker', regardStart: N.regardStart, palette: '#7a6a55',
    when: 'on his stool, 07:00–12:00 and 17:00–21:00',
    schedule: [
      { days: 'all', from: 7, to: 12, placeId: 'tallowRow', spot: 'corvelStool' },
      { days: 'all', from: 17, to: 21, placeId: 'tallowRow', spot: 'corvelStool' },
    ],
    lines: {
      default: [
        '"Forty years on the sump. The heat goes somewhere, you know. Nobody asks where."',
        '"Sit. I will tell you about the time the whole of −104 went quiet."',
        'Corvel is watching the slidewalk the way other people watch water: patiently, for nothing in particular.',
        '"Everybody walks past me. That\'s all right. I walked past plenty."',
        '"You know how many people are on this Row right now? Neither do I. More than were at my wedding, I\'ll tell you that."',
      ],
      low: [
        '"Eh? Oh. Morning. You\'re from 4417. I knew the fellow before you. Whistled. Not well."',
        '"Sit if you like. The stool next to me is nobody\'s. It\'s been nobody\'s a long while."',
        '"Don\'t mind me. I\'m just part of the furniture. Good furniture, mind. Built to last."',
      ],
      warm: [
        '"There\'s my company. Sit, sit. I saved you the stool by not letting anyone else have it."',
        '"Your vent rattles. I can hear it from here. No, I can\'t. But I know it does; they all do on that ring."',
        '"The trick with the sump is respect. The trick with most things is respect. The trick with Hollis is biscuits."',
        '"I\'ve got a story for you, if you\'ve got twenty minutes. If you haven\'t, I\'ve got a shorter one that\'s worse."',
      ],
      close: [
        '"When I go, you\'ll write my name on the board? Chalk, mind. Not paint. Paint is for people who expect to be remembered."',
        '"You are the best thing to happen to this stool in nine years."',
        '"I tell you true things and dress them up a bit. You always know which bits. That\'s why I like telling you."',
      ],
      situations: {
        cough: ['"That cough. I had that cough for six years on the sump. Lung tonic, and sit by the Terraces when you can. Air is medicine they don\'t charge for, up there."'],
        homeless: ['"Sleeping out? Bench two. Away from the vent grille, it drips at four. Ask me how I know. Don\'t, actually."'],
        lantern: ['"Up nine levels! Look at you. You\'ll still come down for an old man\'s stories?"'],
        morning: ['"Morning\'s the best time for the Row. Everybody\'s going somewhere and nobody\'s got there yet."'],
        evening: ['"Evenings, the Row gets honest. People walk slower when they\'re not being paid to walk."'],
      },
    },
  },

  fen: {
    id: 'fen', name: 'Sallow Fen', short: 'Sallow Fen', role: 'Lender, Tallow Row', regardStart: N.regardStart, palette: '#3d3a46',
    when: 'at the table, 10:00–22:00',
    schedule: [{ days: 'all', from: 10, to: 22, placeId: 'tallowRow', spot: 'sallowFen' }],
    lines: {
      default: [
        '"Thirty now, thirty-six in a sixday. Simple sums for simple times."',
        '"I am the only one on this Row who never gossips. Bad for business, good for trust."',
        'Sallow Fen is sitting very still behind a small table with a small ledger, like a heron that has learned arithmetic.',
        '"I do not chase. I roll over. Twenty percent. You will find me patient and expensive."',
        '"People think I enjoy this. I enjoy accuracy. This is where it pays."',
      ],
      low: [
        '"Borrowing or paying?"',
        '"Ninety is my limit for anyone. I have a limit because I have seen what happens without one."',
        '"Don\'t thank me. Pay me."',
      ],
      warm: [
        '"You repay on time. I note it. I don\'t lower the rate, but I note it."',
        '"A word, unpaid for: don\'t borrow to pay me. That\'s how a debt learns to walk."',
        '"I grew up in Orme Deep. Debts there have grandchildren."',
        '"Everyone on the Row owes someone. Most of them owe each other. I am just the one who writes it down."',
      ],
      close: [
        '"If you never come to this table again, I\'d count that a success. Yours, not mine."',
        '"I lent Corvel forty once, twenty years ago. He paid me back in stories. I\'m still not sure who won."',
        '"You\'re careful. Careful people get out of debt and then stop talking to me. I\'ll miss it, a little."',
      ],
      situations: {
        debt: ['"Your balance is in my book. My book is very patient. My book is also very accurate."', '"Due Restday, or it rolls. Rolling is not a punishment; it is merely arithmetic."'],
        rich: ['"You have the look of someone with savings. Keep it. It suits you better than my ledger."'],
      },
    },
  },

  imbry: {
    id: 'imbry', name: 'Ruel Imbry', short: 'Examiner Imbry', role: 'Clerk-examiner, Ostrevane Exchange', regardStart: N.regardStart, palette: '#2f3b55',
    when: 'at the Exchange, 06:00–18:00',
    schedule: [{ days: 'all', from: 6, to: 18, placeId: 'exchange', spot: 'examiner' }],
    lines: {
      default: [
        '"The exam rewards those who read the question. Few do."',
        '"Applications before seven are read by someone awake."',
        'Examiner Imbry is correcting a document that is already correct, as a sort of exercise.',
        '"Two thousand nine hundred and six applicants for one post. I read every application. I remember almost none."',
        '"Penmanship is not examined. But it is noticed. Everything is noticed."',
      ],
      low: [
        '"State your business in one sentence. The sentence may be short."',
        '"Classes are Duoday, Quartday and Restday, eighteen to twenty. Ten credits. Bring your own stylus."',
        '"The exam is Restday at ten. Arrive with a clean collar and a rested head. I can tell which is missing."',
      ],
      warm: [
        '"You attend. You listen. You are, I regret to say, an unusual student."',
        '"Clerkship is mostly patience and spelling. You have one already."',
        '"I was a vat tender, once. Works No. 1. Nobody believes it. My hands remember."',
        '"Study at your terminal. An hour a night. The exam is not hard; it is long, and it is boring, and that is the test."',
      ],
      close: [
        '"Apply early. Wear the suit. Mention me at the Annex. Not by name; just look as if you know someone."',
        '"I would like to see one of mine at a desk this year. Please make it you; the others are hopeless."',
        '"When you pass, come back and tell me. Nobody ever comes back. It would be pleasant to be the exception\'s exception."',
      ],
      situations: {
        ragged: ['"You may not sit the exam like that. Presentable seventy. It is not vanity; it is the rule, which is vanity written down."'],
        tired: ['"You are asleep with your eyes open. Go home. The exam will still be boring on Restday."'],
        clerk: ['"Well. A clerk. I may permit myself a small expression." He does not. But he nearly does.'],
        morning: ['"Early. Good. The early application is the one I read with tea."'],
      },
    },
  },

  wick: {
    id: 'wick', name: 'Wick', short: 'Wick', role: 'Message runner, eleven years old', regardStart: N.regardStart, palette: '#c9a23f',
    when: 'by the noticeboard, 15:00–20:00',
    schedule: [{ days: 'all', from: 15, to: 20, placeId: 'tallowRow', spot: 'noticeBoard' }],
    lines: {
      default: [
        '"Half a credit and I tell you tomorrow. Today is free and boring."',
        '"I ran a message to Kessendine once. They have plants. In boxes. Just sitting there."',
        'Wick is reading the noticeboard upside down, from the top of the frame, hanging by his knees.',
        '"I know every door on the Row by its knock. 4417 knocks like it\'s sorry."',
        '"My mum says I\'ll be a courier for the Bureau. I\'m going to be a pilot. Of an airship. Upperside."',
      ],
      low: [
        '"You want a message run? Quarter credit a level. Half a credit for the stairs, I\'m not a lift."',
        '"I don\'t talk to marks. You\'re not a mark. Probably."',
        '"Busy. Very busy. Extremely. What do you want?"',
      ],
      warm: [
        '"Watch your pocket by the slidewalk at rush. There\'s a woman with a green scarf. She\'s good."',
        '"I saw a real bird once. In the Terraces. It looked at me like I owed it money."',
        '"Pell gives me the broken noodles. I give Pell the news. Pell says that\'s called an economy."',
        '"You\'re all right. For a grown-up. Don\'t tell anyone I said that."',
      ],
      close: [
        '"I keep an eye on you at rush hour. You\'re easy to rob. No offence. It\'s a compliment, really, you\'re nice."',
        '"When I\'m a pilot I\'ll take you Upperside. For free. Well, for cheap."',
        '"Can I tell you a secret? I can\'t read very well. The board, I mean. I remember it. Don\'t tell."',
      ],
      situations: {
        homeless: ['"You\'re out? Sleep hall\'s three. Bench is free but the warden fines you five. Do the maths. I can\'t, but you can."'],
        nameDay: ['"Name-Day! Free Overlook! I\'m going to go and look at the Emperor. I won\'t see him. But I\'ll look."'],
      },
    },
  },

  dask: {
    id: 'dask', name: 'Orrin Dask', short: 'Crew Chief Dask', role: 'Crew Chief, Sump Deck −104', regardStart: N.regardStart, palette: '#9a3d22',
    when: 'on the sump deck, 14:00–23:00',
    schedule: [{ days: 'all', from: 14, to: 23, placeId: 'sump', spot: 'dask' }],
    lines: {
      default: [
        '"Coverall on, mask on, mouth shut. In that order."',
        '"The trench does not care who you are. I respect that about it."',
        'Dask is sitting on an upturned bucket, drinking water with the slow seriousness of a man who has seen what happens when you don\'t.',
        '"Eight metres across, those ducts. Fall in one and you\'re heat. Just heat. Going up."',
        '"I\'ve lost four people in twenty years. I know all their names. I\'d like not to learn yours."',
      ],
      low: [
        '"Who sent you? Never mind. Clock in or clear off."',
        '"Water every hour. I don\'t care if you\'re not thirsty. Your body is lying to you down here."',
        '"New? Stand where I can see you."',
      ],
      warm: [
        '"You drink, you mask, you watch your feet. You\'d be amazed how few people do all three."',
        '"Swing\'s hard on the body. Good on the pocket. Bank the difference; your knees will want it later."',
        '"Corvel Anst trained me. Tell him Dask said the third pump still sticks. He\'ll laugh. It\'s a long story."',
        '"Good shift. I\'ve said that maybe twice this year."',
      ],
      close: [
        '"If you ever want a lead slot down here, it\'s yours. I don\'t say that. You know I don\'t say that."',
        '"You\'re one of the ones I\'d go into the trench after. Don\'t make me."',
        '"Sit. Drink. Five minutes. The heat\'s not going anywhere. Well. It is. Up. But it\'ll wait."',
      ],
      situations: {
        ill: ['"You\'re sick. Go home. Sick people fall into things."'],
        ragged: ['"That coverall\'s more hole than coverall. Mend it before the heat finds the holes for you."'],
      },
    },
  },

  hessa: {
    id: 'hessa', name: 'Hessa Lunn', short: 'Hessa', role: 'Grower, Greenlit Terraces', regardStart: N.regardStart, palette: '#5f8a4a',
    when: 'at her rack, 07:00–19:00',
    schedule: [{ days: 'all', from: 7, to: 19, placeId: 'terraces', spot: 'hessa' }],
    lines: {
      default: [
        '"Smell that? That is chard. Most people never have."',
        '"Take the bruised ones; they taste the same."',
        'Hessa is talking quietly to a tray of seedlings, apparently giving them notice of something.',
        '"Two kilometres of racks and I know which ones are sulking. That one. Look at it. Sulking."',
        '"The magenta light is for the plants. You look terrible in it. Everyone does. Don\'t take it personally."',
      ],
      low: [
        '"Greens are three here, five on your Row. The difference is the expressway and a man named Brannoch."',
        '"Don\'t touch the leaves. They\'re not shy, they\'re just not yours."',
        '"First time? Breathe. Go on. It\'s allowed up here."',
      ],
      warm: [
        '"Here, this pouch is going limp. Take it. It\'ll be fine for a day."',
        '"My grandmother grew on −30 when it was all racks. She said you could hear the roots at night. I think she was being poetic. I hope she was being poetic."',
        '"You\'ve got colour in your face. That\'s the air. Come more often."',
        '"There\'s a plant on rack nine that\'s older than me. Nobody knows what it is. We just keep watering it."',
      ],
      close: [
        '"I named a pepper after you. It\'s small and hot and stubborn. Don\'t take it personally either."',
        '"If you ever want work up here, there\'s a waiting list. I\'ll put you on it. It\'s eleven years long. But you\'d be on it."',
        '"You\'re the only one from the Row who comes up just to sit. Most come for the price. You come for the green."',
      ],
      situations: {
        cough: ['"That chest. Sit on the breathing bench an hour. It\'s better than a tonic and nobody charges you for it."'],
        hungry: ['"You\'re hungry. Eat a leaf. Go on. That one. It\'s fine. I won\'t tell the Ministry."'],
      },
    },
  },

  inspector: {
    id: 'inspector', name: 'Gate inspector', short: 'The inspector', role: 'Kessendine checkpoint', regardStart: N.regardStart, palette: '#26324f', minor: true,
    when: 'at the gate, at all hours',
    schedule: [{ days: 'all', from: 0, to: 24, placeId: 'kessGate', spot: 'inspector' }],
    lines: {
      default: [
        '"Permit. Collar. Thank you."',
        '"Kessendine keeps its own hours. Kindly keep ours while here."',
        'The inspector looks at your collar, then your permit, then your collar again, as if one might have changed.',
        '"Presentable fifty-five in the Kessendine norm. It is a number. Numbers are not personal."',
        '"Day permits expire at local midnight. Kessendine midnight. Not yours."',
        '"Masks are permitted. They are not encouraged. You understand the difference."',
        '"The booth is to your left. The mirror is to your right. Most people use them in the wrong order."',
      ],
      low: [
        '"Step aside, please. There is a queue behind you, and it is better dressed."',
        '"No permit, no entry. I do not make exceptions. I am not authorised to have feelings about it."',
      ],
      warm: [
        '"Good morning. Your collar is very straight today." It may be a joke. It is hard to tell.',
        '"You again. Annex, I suppose. Go through."',
      ],
      close: [
        '"I am told the Annex is pleased with you. I am not supposed to know that. Go through."',
      ],
      situations: {
        ragged: ['"I am afraid not. Not like that. The outfitter is inside, which is unhelpful, I know."'],
        clerk: ['"Employee pass. Good. The light is green for you. Do not let it go to your head."'],
      },
    },
  },

  usher: {
    id: 'usher', name: 'Overlook usher', short: 'The usher', role: 'Sennet Spire Overlook', regardStart: N.regardStart, palette: '#4a4f66', minor: true,
    when: 'at the Overlook, 09:00–17:00 sky time',
    schedule: [{ days: 'all', from: 9, to: 17, placeId: 'overlook', spot: 'usher' }],
    lines: {
      default: [
        '"Mind the glass. People forget it is there and press their faces to it."',
        '"That glint? The Palatine Reach. Three thousand kilometres, give or take."',
        'The usher stands slightly back from the window, the way you stand back from a fire you have sat beside for years.',
        '"First time? Take your time. Nobody talks for the first ten minutes. Then they all say the same thing."',
        '"It is weather. We do not schedule it. Visitors find that difficult."',
        '"The clouds are moving because of wind. Nobody is moving them. Yes, I\'m sure."',
        '"The sun is seven hours ahead of your sector. You will feel strange on the lift down. Everyone does."',
      ],
      low: [
        '"Ticket, please. Thank you. The bench is free; the view is twenty credits, but you have paid for it."',
        '"We close at seventeen, sky time. I will remind you. People forget the time up here."',
      ],
      warm: [
        '"You came back. People do, once they have saved again. I like the ones who come back."',
        '"Try the telescope on the heat towers of Orme Deep. On a clear day you can see them breathe."',
      ],
      close: [
        '"I have worked here eleven years and I still come up early to look before anyone arrives. Don\'t tell the Spire."',
      ],
      situations: {
        nameDay: ['"Name-Day. Free entry. It will be loud. Look anyway; the sky does not mind a crowd."'],
      },
    },
  },
};

export const NPC_IDS = Object.keys(NPCS);

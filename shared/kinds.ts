// What a place really is. The map says "christian" or "park"; the name, and what OpenStreetMap
// knows, say Pentecostal or Catholic, a track or a lake. Each kind has its own things to do.
import type { Area, PlaceType } from "./schema.ts";
import type { Place } from "./places.ts";

export type Tag = "faith" | "solo" | "social" | "body" | "learn" | "money" | "calm" | "brave" | "make" | "low";
/** title, what to do there, the first two minutes, what it suits */
type Act = [title: string, activity: string, first: string, tags: Tag[]];
export interface Kind {
  id: string;
  label: string;
  area: Area;
  /** What this kind of place gives you that others don't. */
  offers: string;
  cost: string;
  minutes: number;
  /** Said as "usually", because it's a habit of such places and not this one's timetable. */
  usually?: string;
  acts: Act[];
}

const kind = (id: string, label: string, area: Area, cost: string, minutes: number, offers: string, acts: Act[], usually?: string): Kind =>
  ({ id, label, area, cost, minutes, offers, acts, usually });

const lookUpService = "Find this week's service time on their page or sign";
const kinds: Kind[] = [
  // ---- Worship ----
  kind("pentecostal", "Pentecostal church", "faith", "Free", 90, "The room prays out loud together, and the music carries the service.", [
    ["Stay through the loud part", "Stand when they stand, and notice the moment you stop watching and start joining.", lookUpService, ["faith", "brave"]],
    ["Ask someone for their testimony", "After the service, ask one person how they ended up here. Just listen.", "Decide the one question you'll ask", ["faith", "social", "brave"]],
    ["Let the worship run long", "Put your phone away for the whole worship set and write down one line that stuck.", "Put your phone on do not disturb now", ["faith", "solo"]],
    ["Bring one thing to the altar call", "Walk in already knowing the one thing you need prayer for.", "Name that one thing in five words", ["faith", "brave"]],
  ], "Sunday late morning, often a weeknight too"),
  kind("catholic", "Catholic church", "faith", "Free", 45, "Quiet you can walk into, and the same words being said around the world that day.", [
    ["Sit in the quiet before Mass", "Get there ten minutes early and sit in the silence. Follow the readings and pick one line.", "Look up today's Mass time", ["faith", "calm", "solo"]],
    ["Walk the Stations slowly", "Go around the fourteen Stations of the Cross. Stop longest at the one that bothers you.", "Put on shoes and leave the headphones", ["faith", "calm", "solo"]],
    ["Light a candle for one person", "Light one for somebody you've been carrying, then text them that you thought of them.", "Decide who it's for", ["faith", "social", "low"]],
    ["Read one window like a page", "Choose a stained glass window and work out the story it tells before you look it up.", "Check if the doors are open today", ["faith", "learn", "low"]],
  ], "daily Mass on weekdays, several on Sunday"),
  kind("orthodox", "Orthodox church", "faith", "Free", 90, "Incense, chant and icons. It's built so your whole body prays, not only your head.", [
    ["Stand through part of the Liturgy", "Stand at the back for half an hour and let the chant do the work. You don't have to know the words.", lookUpService, ["faith", "brave"]],
    ["Look at one icon for five minutes", "Pick one icon. Notice what the hands are doing, then ask someone who it is.", "Pick clothes that cover shoulders and knees", ["faith", "calm", "learn"]],
    ["Stay for coffee hour", "Stay after and tell one person it's your first time. They'll take it from there.", "Set an alarm for Sunday", ["faith", "social", "brave"]],
    ["Learn one line of the chant", "Catch one repeated line and leave knowing what it means.", "Listen to one minute of Orthodox chant", ["faith", "learn"]],
  ], "Sunday morning, and it starts early"),
  kind("baptist", "Baptist church", "faith", "Free", 75, "The sermon is the center, and people will notice you're new.", [
    ["Take notes like it's a class", "Write down the sermon's one main claim, and one place you'd push back.", "Put a pen in your pocket", ["faith", "learn"]],
    ["Let someone welcome you", "Arrive five minutes early and let a greeter actually talk to you.", lookUpService, ["faith", "social"]],
    ["Hear the choir from the third row", "Sit close enough to see faces. Notice who means every word.", "Pick Sunday or a weeknight", ["faith", "low"]],
    ["Show up for Bible study", "Go on the small night, not the big one. Say one thing out loud.", "Find which night they meet", ["faith", "social", "brave"]],
  ], "Sunday morning, with Bible study midweek"),
  kind("ame", "AME or Methodist church", "faith", "Free", 70, "Faith here has always come with showing up for the neighborhood.", [
    ["Ask what they're building", "Ask someone what this church does on a Tuesday. That's where you'll see who they are.", "Read the notice board outside", ["faith", "social", "learn"]],
    ["Find the cornerstone", "Find the date on the building, then find out who was here that year.", "Look up the church's name and the word history", ["faith", "learn", "low"]],
    ["Sing the hymn all the way", "Pick up the hymnal and sing every verse, badly if needed.", lookUpService, ["faith", "brave"]],
    ["Offer an hour", "Ask if there's one thing that needs two hands this week, and do it.", "Write the sentence you'll say", ["faith", "social"]],
  ], "Sunday morning"),
  kind("presbyterian", "Presbyterian or Lutheran church", "faith", "Free", 65, "Thoughtful, orderly, and good if you like your faith explained.", [
    ["Follow the order of service", "Take the printed bulletin and work out why each part comes where it does.", lookUpService, ["faith", "learn"]],
    ["Ask the pastor one hard question", "Bring the question you think is too blunt, and ask it kindly.", "Write the question down", ["faith", "brave", "learn"]],
    ["Listen to the organ", "Sit where you can feel the low notes and let your mind go quiet for one piece.", "Check for a weekday concert", ["faith", "calm", "low"]],
  ], "Sunday morning"),
  kind("episcopal", "Episcopal church", "faith", "Free", 60, "Old words, open doors, and usually a building worth looking up at.", [
    ["Try evening prayer", "Go to the smallest service of the week. Fewer people, more room to think.", "Look for evensong or compline on their page", ["faith", "calm"]],
    ["Read the names on the walls", "Find one name on a plaque or window and learn who they were.", "Check if it's open on weekdays", ["faith", "learn", "low"]],
    ["Say the creed and mean one line", "When everyone says the creed, pick the one line you're surest of today.", lookUpService, ["faith", "solo"]],
  ], "Sunday morning, sometimes a weekday evening"),
  kind("quaker", "Quaker meeting", "faith", "Free", 60, "An hour of shared silence. Nobody leads, and anyone may speak.", [
    ["Sit an hour in shared silence", "Nobody leads. Notice what your mind reaches for at minute ten, and at minute forty.", "Sit still for two minutes right now", ["faith", "calm", "brave"]],
    ["Ask what they're listening for", "Afterward, ask someone what the silence is for. Every one of them will say it differently.", "Find the meeting time", ["faith", "social", "learn"]],
  ], "Sunday mid-morning"),
  kind("adventist", "Seventh-day Adventist church", "faith", "Free", 80, "They keep Saturday completely free, which is its own lesson.", [
    ["Borrow a real Sabbath", "Go on a Saturday, and keep the rest of the day free of work after it.", "Move one Saturday task to Friday", ["faith", "calm"]],
    ["Stay for the potluck", "Many share a meal after. Sit with people older than you.", "Check their page for this Saturday", ["faith", "social"]],
  ], "Saturday morning"),
  kind("holiness", "Apostolic or Holiness church", "faith", "Free", 100, "People dress up, stay long, and mean it.", [
    ["Dress for it", "Wear the best thing you own and notice what that does to how you walk in.", "Lay the clothes out tonight", ["faith", "brave"]],
    ["Count the generations", "Find the oldest and youngest person singing the same song.", lookUpService, ["faith", "low"]],
    ["Thank a mother of the church", "Find one of the older women who run everything, and ask her what she's praying for.", "Practice saying it simply", ["faith", "social"]],
  ], "Sunday late morning, and it can run past lunch"),
  kind("church", "Church", "faith", "Free", 70, "A small neighborhood church, where one new face changes the room.", [
    ["Sit in the back row", "You don't owe anyone anything. Sit at the back and catch one sentence worth keeping.", lookUpService, ["faith", "low", "solo"]],
    ["Meet the person at the door", "Ask whoever greets you how long they've been coming. Stay for the answer.", "Walk past once so the first time isn't the first time", ["faith", "social"]],
    ["Pray here, then leave", "No service needed. Stand outside or inside, and pray one honest minute.", "Decide what the minute is about", ["faith", "solo", "low"]],
    ["Compare it with home", "Notice one thing they do that your own church doesn't, and ask yourself which you'd miss.", "Remember how your own service starts", ["faith", "learn"]],
    ["Read what's on the sign", "The sign outside says what they care about. Decide whether you agree with it.", "Look it up on street view", ["faith", "low", "learn"]],
  ], "Sunday morning"),
  kind("mosque", "Mosque", "faith", "Free", 45, "Five times a day, everything stops for prayer. That kind of rhythm is rare.", [
    ["Visit as a respectful guest", "Message first and ask if a visitor is welcome. Take your shoes off and sit at the back.", "Write the two-line message asking", ["faith", "brave", "learn"]],
    ["Learn what the five prayers are", "Find out the time of each one today, and what stops when they come.", "Look up today's prayer times", ["faith", "learn", "low"]],
    ["Talk about fasting", "Ask someone what Ramadan does to them that nothing else does.", "Think about what you've ever fasted from", ["faith", "social"]],
  ], "Friday midday is the main gathering"),
  kind("synagogue", "Synagogue", "faith", "Free", 90, "The prayers Jesus grew up with are still sung here, in the same language.", [
    ["Hear the Psalms in Hebrew", "Ask if a guest is welcome on Friday evening. Listen for one psalm you already know.", "Email to ask, since many need to expect you", ["faith", "brave", "learn"]],
    ["Ask about an argument", "Ask someone for a question their tradition has argued about for a thousand years.", "Think of one you argue with yourself", ["faith", "social", "learn"]],
  ], "Friday evening and Saturday morning"),
  kind("buddhist", "Buddhist temple", "faith", "Free or a donation", 50, "Beginners are normal here, and most of it is learning to sit.", [
    ["Sit with beginners", "Look for an open sitting. Notice how long you last before you want to fix something.", "Breathe slowly ten times now", ["calm", "brave"]],
    ["Walk in and go slow", "Take your shoes off, go half your normal speed, and notice one thing you'd have missed.", "Check visitor hours", ["calm", "low", "learn"]],
  ], "open sittings on weekends"),
  kind("temple", "Place of worship", "faith", "Free", 45, "Someone else's holy place, which shows you things about your own.", [
    ["Ask what happens here", "Ask one person what a first visitor should know. Then do it.", "Look up what to wear", ["faith", "learn", "brave"]],
    ["Be a quiet guest", "Stay fifteen minutes, say little, and leave with one respectful question answered.", "Check visitor hours", ["faith", "calm", "low"]],
  ]),
  // ---- Outside ----
  kind("track", "Running track", "body", "Free", 25, "Measured distance. You can't lie to yourself about it.", [
    ["Run one honest lap", "One lap at a pace you can hold, one walking. Repeat until it stops being easy. Write the number down.", "Put your shoes by the door", ["body", "solo"]],
    ["Race last week's you", "Time one lap. That's the number to beat next time, and nothing else counts.", "Open the stopwatch on your phone", ["body", "brave"]],
    ["Walk four laps and pray", "A mile, no headphones. One lap for each person on your mind.", "Pick the four people", ["body", "faith", "low"]],
  ]),
  kind("water", "Park by the water", "mind", "Free", 35, "Water gives your eyes somewhere far away to rest.", [
    ["Walk until you see the water", "Go to the edge, sit, and don't take your phone out until you've counted ten things moving.", "Fill a water bottle", ["calm", "low", "solo"]],
    ["Follow the shore one way", "Walk along the water for fifteen minutes, then turn around. Use the way back to decide one thing.", "Name the decision", ["calm", "body"]],
    ["Bring the hard phone call here", "Make the call you've been putting off while you look at something bigger than it.", "Find their name in your phone", ["social", "brave"]],
    ["Catch the last light on it", "Be here twenty minutes before sunset and stay until the color goes.", "Check when the sun sets", ["calm", "low"]],
  ]),
  kind("trail", "Trail or big park", "body", "Free", 60, "Big enough to get a little lost, which is the point.", [
    ["Take the path you don't know", "At the first fork, pick the one you can't see the end of. Turn back at thirty minutes.", "Charge your phone to half", ["body", "brave"]],
    ["Climb to the highest bit", "Find the highest ground here and stand on it for one minute.", "Put on shoes you don't mind getting dirty", ["body", "calm"]],
    ["Walk it with someone", "Side by side is easier than face to face. Invite the person you owe a real conversation.", "Text them one line", ["social", "body"]],
  ]),
  kind("garden", "Garden", "mind", "Free", 25, "Someone kneels in the dirt here so the block has something growing.", [
    ["Learn one plant's name", "Find something growing that you can't name, and leave knowing what it is.", "Open your camera", ["calm", "learn", "low"]],
    ["Thank whoever grows this", "If someone's working, tell them it's good and ask what they're growing.", "Walk over there without a plan", ["social", "low"]],
    ["Put your hands in it", "Ask if they take help, then give it twenty minutes of weeding.", "Pick clothes that can get dirty", ["social", "make"]],
  ]),
  kind("playground", "Playground", "body", "Free", 20, "Bars, steps and space. That's a whole gym if you let it be.", [
    ["Hang from the bars", "See how long you can hang. Rest. Do it three times and keep the best one.", "Shake your arms out", ["body"]],
    ["Do ten, rest, do ten", "Ten push-ups, ten step-ups, a minute's rest. Three rounds, then go home.", "Do one push-up now", ["body"]],
  ], "best early or late, when no kids need it"),
  kind("square", "City square or small park", "mind", "Free", 20, "A pocket of outside, small enough to fit between two other things.", [
    ["Sit on one bench for ten minutes", "No phone. Guess where three strangers are going.", "Stand up", ["calm", "low", "solo"]],
    ["Eat lunch out here", "Bring what you were going to eat anyway, and eat it looking at trees.", "Put the food in a bag", ["calm", "low"]],
    ["Walk its whole edge", "Go all the way around, slowly, and find one thing that's been there longer than you.", "Put your shoes on", ["body", "low", "learn"]],
    ["Read one chapter here", "Bring a real book. One chapter, then you're free.", "Put the book by your keys", ["learn", "calm"]],
    ["Decide one thing on foot", "Walk loops until you've made the decision you keep reopening. Then stop walking.", "Say the decision as a question", ["calm", "body"]],
  ]),
  kind("dogpark", "Dog park", "people", "Free", 20, "The easiest place there is to talk to strangers. The dogs start it for you.", [
    ["Meet three dogs", "Ask three dogs' names. You'll forget to ask the owners', and that's fine.", "Walk by and slow down", ["social", "low"]],
  ]),
  kind("view", "View or landmark", "mind", "Free", 25, "It was put here so people would stop and look.", [
    ["Find where the photo is taken from", "Find the spot everyone photographs, then find a better one.", "Clean your camera lens", ["make", "low"]],
    ["Learn why it's here", "Read the plaque, then look up the part the plaque leaves out.", "Search its name and the word controversy", ["learn", "low"]],
    ["Say your year out loud", "Stand where you can see far, and say what you want to be true a year from now.", "Write it in one sentence", ["brave", "calm"]],
  ]),
  // ---- Body ----
  kind("boxing", "Boxing or martial arts gym", "body", "Free trial, usually", 60, "Nobody here cares how you look. They care if you come back.", [
    ["Ask for the beginner class", "Tell them it's day one. Learn the stance and one combination.", "Check their page for a trial", ["body", "brave"]],
    ["Last three rounds on a bag", "Three rounds. When you want to stop, throw five more.", "Find out if they lend gloves", ["body", "brave"]],
  ]),
  kind("yoga", "Yoga or pilates studio", "body", "Often a cheap first class", 60, "An hour where someone else decides what you do next.", [
    ["Take the slowest class", "Pick the one with gentle or beginner in the name. Stay for the lying down part.", "Look for a new-student deal", ["body", "calm"]],
    ["Find your worst stretch", "Notice which one you hate. That's the one to do at home this week.", "Touch your toes once", ["body", "learn"]],
  ]),
  kind("rec", "Recreation center", "body", "Free or a few dollars", 60, "City-run, cheap, and full of regulars.", [
    ["Ask what's free", "Ask the front desk what's open tonight. They always know something the website doesn't.", "Look up their closing time", ["body", "social", "money"]],
    ["Get in a pickup game", "Say 'I got next' and mean it.", "Put shorts in your bag", ["body", "social", "brave"]],
    ["Learn the machines nobody uses", "Pick the machine you always walk past and get someone to show you.", "Bring a towel", ["body", "learn"]],
  ]),
  kind("gym", "Gym", "body", "Day pass or trial", 55, "Everything you need to make one number go up.", [
    ["Lift one number heavier", "Pick one lift. Beat last time by the smallest plate there is, then write it down.", "Find your last number", ["body"]],
    ["Ask someone for a form check", "Ask the person whose form you trust to watch one set.", "Pick the lift you're least sure of", ["body", "social", "brave"]],
    ["Just do the warm-up", "Only promise yourself ten minutes. You're allowed to leave after.", "Put your gym clothes on", ["body", "low"]],
    ["Train what you skip", "You know which one it is. Do that first, while you're fresh.", "Say it out loud", ["body"]],
  ]),
  kind("basketball", "Basketball court", "body", "Free", 45, "A hoop doesn't care what kind of day you had.", [
    ["Make 25 from your spot", "Makes, not shots. Don't leave until it's 25.", "Find the ball", ["body", "solo"]],
    ["Call next", "Walk up to a running game and ask who's got next.", "Put your shoes in the bag", ["body", "social", "brave"]],
    ["Free throws when you're tired", "Sprint the court twice, shoot two. Five rounds. Count the makes.", "Fill a water bottle", ["body", "solo"]],
    ["Teach somebody one move", "If a kid's out here, show them the one thing you wish you'd learned early.", "Remember who showed you", ["body", "social"]],
    ["Left hand only", "Ten minutes, weak hand only. It'll be ugly. That's how it gets better.", "Dribble with it once today", ["body", "brave"]],
  ]),
  kind("tennis", "Tennis court", "body", "Free", 45, "All you need is a racket, a wall and somebody to lose to.", [
    ["Rally to twenty", "Don't play points. Keep one ball alive for twenty hits.", "Text one person 'tennis?'", ["body", "social"]],
    ["Serve a whole basket", "Serve until your arm finds the rhythm. Count the last ten that land.", "Find someone who'll lend a racket", ["body", "solo"]],
  ]),
  kind("field", "Field", "body", "Free", 40, "Open grass and lines already painted for you.", [
    ["Sprint the short side", "Eight sprints across, walk back each time. Done in fifteen minutes.", "Warm up with a slow jog there", ["body", "solo"]],
    ["Join whoever's playing", "Stand where they can see you and ask if they need one more.", "Check when people usually play", ["body", "social", "brave"]],
  ]),
  kind("skate", "Skate park", "body", "Free", 40, "Everyone here has fallen in front of strangers, so nobody minds.", [
    ["Watch one person land it", "Pick someone failing the same trick and stay until they land it. They will.", "Go around sunset", ["learn", "low"]],
    ["Drop in on something small", "Pick the smallest ramp. Fall once on purpose so it's over with.", "Ask someone to borrow a board", ["body", "brave"]],
  ]),
  kind("court", "Court or pitch", "body", "Free", 35, "Open, close and free. The only thing missing is you.", [
    ["Play twenty minutes of anything", "Whatever's painted on the ground, play that. Badly counts.", "Text one person to come", ["body", "social"]],
    ["Use the lines", "Suicides on the lines. Four rounds, a minute's rest between.", "Tie your shoes", ["body", "solo"]],
  ]),
  kind("climbing", "Climbing gym", "body", "Day pass and shoes", 75, "Your brain goes quiet, because it has to.", [
    ["Finish one route you fell off", "Pick one you can't do yet. Give it five real tries and keep the best one.", "Look up the day pass price", ["body", "brave"]],
    ["Ask for the beta", "Ask someone how they'd climb it. Climbers love that question.", "Cut your nails", ["body", "social"]],
  ]),
  kind("pool", "Pool", "body", "Free or a few dollars", 40, "The only place your phone can't follow you.", [
    ["Swim until you lose count", "Slow laps. When you forget the number, you're done.", "Find your swimsuit", ["body", "calm"]],
    ["Float for two minutes", "Do your laps, then lie on your back and hear nothing.", "Check the open swim times", ["calm", "low"]],
  ]),
  // ---- Mind ----
  kind("campuslib", "University library", "mind", "Free", 60, "Everyone around you is working, so you will too.", [
    ["Finish one thing before you leave", "Pick a single task at the door. You don't get up until it's finished or an hour is gone.", "Write the task on paper", ["learn", "solo"]],
    ["Find the quiet floor", "Go up until nobody's talking. That's your floor now.", "Pack your charger", ["calm", "solo"]],
    ["Ask a librarian the real question", "Tell them what you're trying to figure out. They'll know a database you don't.", "Write the question in one line", ["learn", "social"]],
  ]),
  kind("library", "Public library", "mind", "Free", 50, "Free books, free heat, free help, and nobody selling you anything.", [
    ["Take home a book you'd never buy", "Go to a shelf you've never stood in front of. Take the third book that surprises you.", "Find your library card", ["learn", "low"]],
    ["Use their free help", "Ask what they offer for job seekers. Most branches do résumés, printing and practice interviews.", "Put your résumé on your phone", ["money", "social"]],
    ["Read ten pages at the window", "Ten pages, best seat in the place. Then decide whether to stay.", "Put a book by your keys", ["learn", "calm"]],
  ]),
  kind("bookshop", "Bookshop", "mind", "Free to look", 35, "Someone chose every one of these on purpose.", [
    ["Ask what they'd hand you", "Tell whoever works here the last thing you loved and let them pick.", "Remember the last thing you loved", ["learn", "social"]],
    ["Read three first pages", "Three books, first page each. You'll know which one wants you.", "Pick a subject you know nothing about", ["learn", "low"]],
  ]),
  kind("house", "Historic house", "mind", "A few dollars", 50, "Real people lived, argued and ate dinner in these rooms.", [
    ["Find the room they hid", "Ask the guide what visitors aren't usually told.", "Check which days it opens", ["learn", "social"]],
    ["Choose whose life you'd want", "Walk through and pick which person in the house you'd have been. Be honest about the odds.", "Look up who lived there", ["learn"]],
  ]),
  kind("museum", "Museum", "mind", "Check for a free day", 75, "You'll forget most of it. One piece will follow you home.", [
    ["Only see one room", "One room, every label, nothing else. Leave wanting more.", "Check for a pay-what-you-wish day", ["learn", "calm"]],
    ["Find the thing you'd save", "If the building caught fire, which one are you carrying out? Know why.", "Look at their page for what's on", ["learn"]],
    ["Stand still for three minutes", "Pick one piece. Three minutes, timed. The third minute is when you start seeing it.", "Set a three minute timer once, now", ["calm", "learn", "low"]],
  ]),
  kind("maker", "Maker space", "work", "Ask about an open night", 60, "Tools you don't own, and people who'll show you.", [
    ["Ask to see what someone's building", "Ask one person what they're stuck on. It's usually a good story.", "Check for an open house", ["make", "social"]],
    ["Make one small broken thing work", "Bring something broken from home and fix it here.", "Find the broken thing", ["make", "learn"]],
  ]),
  kind("campus", "Campus", "work", "Free", 30, "You can walk into more rooms here than you think.", [
    ["Read every poster on one board", "Find a crowded bulletin board and take a photo of one thing you'd actually go to.", "Put your shoes on", ["learn", "low"]],
    ["Walk in somewhere new", "Go into one building you've never had a reason to enter. Find its best seat.", "Pick the building", ["brave", "low"]],
    ["Thank one professor", "Find the one who helped, and tell them what it did.", "Check their office hours", ["social", "brave"]],
  ]),
  // ---- Food and people ----
  kind("coffee", "Coffee shop", "people", "About $5", 40, "The price of one drink buys you an hour of somebody else's table.", [
    ["One drink, one finished thing", "Order, sit, and finish one small thing before the cup's empty.", "Pick the one small thing", ["solo", "learn"]],
    ["Bring someone, phones face down", "Invite someone you like but don't know well. Phones face down until the cups are empty.", "Text them a day and a time", ["social"]],
    ["Learn the barista's name", "Ask it, use it, and remember it next time.", "Think of what you'll order", ["social", "low", "brave"]],
    ["Write one page by hand", "One page, pen, no editing. Nobody reads it but you.", "Put paper in your bag", ["calm", "solo", "make"]],
    ["Order what they're proud of", "Ask what they'd make for themselves and get that.", "Check when they close", ["low", "brave"]],
  ]),
  kind("bakery", "Bakery or sweet shop", "people", "About $4", 15, "Somebody was up at four for this.", [
    ["Buy one to give away", "Get one thing for somebody who isn't expecting it.", "Decide who", ["social", "low"]],
    ["Ask what just came out", "Order whatever's still warm.", "Go before ten if you can", ["low"]],
  ]),
  kind("african", "Ethiopian or African restaurant", "people", "$12 to $20", 60, "One plate for everybody. You have to sit close.", [
    ["Share one plate", "Order for the table, eat with your hands, and feed somebody a bite.", "Text someone who's never had it", ["social"]],
    ["Ask where the recipe's from", "Ask which city, or whose mother.", "Check if they're open today", ["social", "learn"]],
  ]),
  kind("pizza", "Pizza place", "people", "Under $10", 20, "Nobody has ever had a serious meeting here. Use that.", [
    ["Split one with somebody", "Two people, one pizza, no plan.", "Send 'pizza?' to one person", ["social", "low"]],
    ["Sit in, don't take out", "Eat it here, on a real seat, without a screen.", "Know what you're ordering", ["calm", "low"]],
  ]),
  kind("world", "Restaurant from somewhere else", "people", "$10 to $20", 50, "A whole country's comfort food, a few blocks away.", [
    ["Order the one you can't pronounce", "Point at it. Ask how it's said, and say it right on the way out.", "Skim the menu online", ["brave", "learn"]],
    ["Ask what they eat at home", "Ask whoever serves you what they'd eat here on a bad day.", "Go at a quiet hour", ["social", "brave"]],
    ["Take someone who's homesick", "Think of who misses home. This is a good place to ask about it.", "Text them", ["social"]],
  ]),
  kind("restaurant", "Restaurant", "people", "$10 to $20", 50, "Food's the excuse. Who you bring is the point.", [
    ["Eat slow with one person", "Put the fork down between bites and ask the question you actually want answered.", "Pick the person", ["social"]],
    ["Take yourself out", "Table for one, no phone. It's only strange for four minutes.", "Check the menu for protein", ["solo", "brave"]],
    ["Ask for the cook's favorite", "Skip the menu. Ask what the kitchen is proud of.", "Check they're open", ["brave", "low"]],
    ["Pay for somebody", "Cover one person's food without making it a thing.", "Set your limit first", ["social", "money"]],
  ]),
  kind("bar", "Bar or club", "people", "About $8", 60, "Loud enough that nobody overhears you.", [
    ["Go for one hour only", "Pick your leaving time before you walk in, then keep it.", "Tell someone when you'll be home", ["social"]],
    ["Order something without alcohol", "Get a soda and lime and see how much of the night is really about the drink.", "Decide who's coming", ["social", "learn"]],
  ]),
  kind("community", "Community center", "people", "Free", 60, "This is where the neighborhood keeps its spare hands.", [
    ["Ask what they need this week", "Walk in and ask. Then do one of the things they say.", "Find their phone number", ["social", "brave"]],
    ["Show up to one class", "Pick whatever's on that you'd be worst at.", "Look at this week's calendar", ["learn", "brave"]],
    ["Teach what you know for an hour", "You know something that somebody here needs. Offer it once.", "Name the thing", ["social", "make"]],
  ]),
  // ---- Art and nights ----
  kind("artwork", "Public art", "mind", "Free", 10, "It's been out here in the rain, waiting for someone to look properly.", [
    ["Figure out what it's angry about", "Stand in front of it. Decide what it wants from you before you read anything.", "Look up the artist's name", ["learn", "low"]],
    ["Draw it badly", "Two minutes, any paper. Drawing makes you see what looking misses.", "Find a pen", ["make", "low"]],
    ["Show it to someone", "Send one person a photo and ask what they see. Don't tell them what you see.", "Clean your camera lens", ["social", "low"]],
    ["See it from the back", "Walk all the way around. The back is the part nobody posed.", "Put it on your way somewhere", ["learn", "low"]],
    ["Give it a new name", "Name it something true. Then look up what the artist called it.", "Guess from the photo first", ["make", "learn", "low"]],
  ]),
  kind("gallery", "Gallery or arts center", "mind", "Free", 35, "You're allowed to walk in and buy nothing. Everybody does.", [
    ["Pick the one you'd live with", "If one came home with you, which? Then work out why.", "Check when they're open", ["learn", "low"]],
    ["Go on opening night", "Openings are free and full of people who want to talk about something.", "Follow their page", ["social", "brave"]],
    ["Ask the artist's price and reason", "Ask what one costs and how it was made. You'll learn how someone gets paid for this.", "Think of one honest question", ["money", "learn", "brave"]],
  ]),
  kind("theatre", "Theater", "mind", "Ask about rush tickets", 120, "It happens once, in front of you, and then it's gone.", [
    ["Sit closer than is comfortable", "Get the cheap front seat. Watch the hands, not only the faces.", "Search for student rush", ["learn", "brave"]],
    ["Argue about it afterward", "Bring someone who'll disagree with you, and walk home slowly.", "Text that person", ["social"]],
  ]),
  kind("music", "Music venue", "mind", "$10 to $25", 120, "The band doesn't know yet if tonight will be the good one.", [
    ["See somebody you've never heard", "Pick by the name alone. Stay for four songs.", "Look at what's on this week", ["brave"]],
    ["Stand near the sound desk", "It sounds best there. Close your eyes for one whole song.", "Put earplugs in your pocket", ["calm", "learn"]],
  ]),
  kind("cinema", "Cinema", "mind", "$8 to $15", 130, "Two hours where nothing can reach you.", [
    ["See one you know nothing about", "No trailer, no reviews. Walk in blind.", "Look at tonight's times, not the plots", ["brave", "calm"]],
    ["Stay through the credits", "Don't reach for your phone until the lights are up. Decide what it was about first.", "Pick who's coming", ["calm", "low"]],
  ]),
  // ---- Come up ----
  kind("thrift", "Thrift shop", "work", "Under $15", 30, "Everything's been somebody's favorite once.", [
    ["Find one thing worth ten times more", "Check the brand, the seams, the sold listings. Find one real flip.", "Set a $15 limit", ["money", "learn"]],
    ["Dress the person you're becoming", "Find one piece you could wear to the interview.", "Name three words for how you want to dress", ["money", "make"]],
    ["Bring one thing to give away", "One in before one out. Give something up before you look.", "Pull one thing from your closet", ["calm", "social"]],
  ]),
  kind("market", "Market", "work", "Free to look", 30, "Every stall is a tiny business, run by someone who'll tell you about it.", [
    ["Ask a vendor how they started", "Ask what the first month was like.", "Bring a little cash", ["money", "social"]],
    ["Buy one thing you've never cooked", "Ask how they'd cook it. Make it tonight.", "Check your kitchen for oil and salt", ["learn", "make"]],
  ]),
  kind("bank", "Bank", "work", "Free", 25, "Ten awkward minutes here can save you a year of fees.", [
    ["Ask what you're paying for", "Ask them to list every fee on your account, and which ones can go.", "Open your last statement", ["money", "brave"]],
    ["Open the boring account", "Ask about a savings account with no fee and no minimum.", "Bring your ID", ["money"]],
  ], "weekday business hours"),
  kind("work", "Coworking or job center", "work", "Ask for a day pass", 90, "The people in here are all in the middle of building something.", [
    ["Send one application from here", "One good one, not ten. Leave when it's sent.", "Open the job listing", ["money", "solo"]],
    ["Ask someone what they do", "Ask, then ask how they got into it.", "Practice your own one-line answer", ["money", "social", "brave"]],
  ]),
  kind("cars", "Car place", "work", "Free to ask", 25, "People who know cars enjoy explaining them.", [
    ["Learn one thing a mechanic checks first", "Ask what they'd look at before buying anything used.", "Think of the car you'd want", ["learn", "money", "social"]],
  ]),
  kind("bikes", "Bike shop or rental", "body", "About $5 to ride", 40, "Faster than walking, and you still notice everything.", [
    ["Ride somewhere with no reason", "Twenty minutes out, any direction. Then ride home a different way.", "Check the rental app", ["body", "calm"]],
  ]),
];
const byId = new Map(kinds.map((k) => [k.id, k]));
export const allKinds = kinds;

const has = (re: RegExp) => (s: string) => re.test(s);
// First match wins, so the particular comes before the general.
const worship: [(s: string) => boolean, string][] = [
  [has(/\b(mosque|masjid|islamic|muslim)\b/i), "mosque"],
  [has(/\b(synagogue|jewish|chabad|hillel|beth (?:el|israel|shalom|am)|rodeph|b'?nai)\b/i), "synagogue"],
  [has(/buddh|zen\b|ch[uù]a\b|tibetan/i), "buddhist"],
  [has(/\b(quaker|friends meeting|meeting ?house)\b/i), "quaker"],
  [has(/adventist/i), "adventist"],
  [has(/\b(orthodox|coptic|tewahedo|medhane|ukrainian catholic|byzantine)\b/i), "orthodox"],
  [has(/\b(pentecostal|assembl(?:y|ies) of god|foursquare|full gospel|deliverance|iglesia de dios|church of god in christ|cogic|revival|holy ghost)\b/i), "pentecostal"],
  [has(/\b(apostolic|holiness|sanctified|tabernacle|church of god)\b/i), "holiness"],
  [has(/\b(baptist|bautista)\b/i), "baptist"],
  [has(/\b(a\.?m\.?e\.?|methodist|methodist_episcopal|united_methodist|wesley\w*|bethel)\b/i), "ame"],
  [has(/\b(presbyterian\w*|lutheran\w*|luthern|reformed|church of christ|united church)\b/i), "presbyterian"],
  [has(/\b(episcopal\w*|anglican)\b/i), "episcopal"],
  [has(/\b(catholic|roman|our lady|st\.? (?:bridget|hugh|martin|malachy|edward|veronica|francis|patrick|anthony|joseph)|sacred heart|immaculate|basilica|cathedral|shrine|parish|rectory|gesu)\b/i), "catholic"],
];
const words: Partial<Record<PlaceType, [RegExp, string][]>> = {
  park: [
    [/\bdog\b/i, "dogpark"], [/\b(track|running)\b/i, "track"], [/\b(garden|farm|arboretum|orchard|greenhouse)\b/i, "garden"],
    [/\b(lake|river|creek|pond|reservoir|water\w*|boat\w*|canoe|pier|harbor|beach|falls|banks|penn treaty|wharf|schuylkill)\b/i, "water"],
    [/\b(playground|rec(?:reation)? center)\b/i, "playground"], [/\b(trail\w*|woods|forest|preserve|valley|wissahickon|fairmount|hill|state park|nature)\b/i, "trail"],
  ],
  gym: [
    [/\b(box\w*|mma|muay|jiu|karate|martial|judo|taekwondo|wrestl\w*|fight)\b/i, "boxing"], [/\b(yoga|pilates|barre)\b/i, "yoga"],
    [/\b(boulder\w*|climb\w*)\b/i, "climbing"], [/\btennis\b/i, "tennis"], [/\b(rec(?:reation)?|community|ymca|y\.m\.c\.a|boys|student)\b/i, "rec"],
  ],
  courts: [[/basketball|\bhoops?\b/i, "basketball"], [/tennis|pickleball/i, "tennis"], [/skate/i, "skate"], [/track|running/i, "track"], [/soccer|football|field|baseball|softball|lacrosse/i, "field"]],
  library: [[/\b(university|college|law|medical|health|upper school|seminary|campus|charles|widener)\b/i, "campuslib"]],
  museum: [[/\b(house|mansion|hall|homestead|cottage)\b/i, "house"]],
  cafe: [[/\b(bak(?:ery|ed|e)|donuts?|doughnuts?|cake|cupcake|ice cream|gelato|dessert|pastr\w*|water ice)\b/i, "bakery"]],
  food: [
    [/\b(ethiopia\w*|eritrea\w*|habesha|abyssinia\w*|african|senegal\w*|nigerian|ghana\w*|somali|injera|addis|kaffa)\b/i, "african"], [/\bpizz\w*/i, "pizza"],
    [/\b(bak(?:ery|ed)|donuts?|ice cream|water ice)\b/i, "bakery"], [/\b(coffee|cafe|café|espresso)\b/i, "coffee"],
    [/\b(thai|chinese|szechuan|sichuan|hunan|shan chuan|vietnam\w*|pho|korean|japan\w*|sushi|ramen|indian|curry|tandoor\w*|halal|lebanese|syrian|turkish|greek|gyro|mediterran\w*|mexican|taqueria|tacos?|puerto|dominican|cuban|caribbean|jamaican|jerk|haitian|peruvian|brazil\w*|afghan|persian|pakistani|bangla\w*|uzbek|dumplings?|noodles?|falafel|kebab|kabob|arepa\w*|empanada\w*)\b/i, "world"],
  ],
  gallery: [[/\bartwork\b/i, "artwork"]],
};
const fallback: Record<PlaceType, string> = {
  worship: "church", library: "library", cafe: "coffee", food: "restaurant", nightlife: "bar", museum: "museum", gallery: "gallery", theatre: "theatre", music: "music", cinema: "cinema",
  park: "square", view: "view", gym: "gym", courts: "court", climbing: "climbing", pool: "pool", books: "bookshop", community: "community", campus: "campus", bank: "bank", work: "work",
  thrift: "thrift", market: "market", dealer: "cars", garage: "cars", fuel: "cars", bikes: "bikes", maker: "maker",
};

/** `hint` is what OpenStreetMap adds once it has been asked: denomination, cuisine, sport. */
export function kindOf(place: Pick<Place, "name" | "type" | "detail">, hint = ""): Kind {
  const told = hint.replace(/_/g, " ");
  if (place.type === "worship") {
    // What the record says beats a guess from the name.
    const id = (told && worship.find(([t]) => t(told))?.[1]) || worship.find(([t]) => t(place.name))?.[1] || worship.find(([t]) => t(place.detail))?.[1];
    return byId.get(id ?? (place.detail && place.detail !== "christian" && place.detail !== "undefined" ? "temple" : "church"))!;
  }
  const text = `${told} ${place.name} ${place.detail.replace(/_/g, " ")}`;
  const id = words[place.type]?.find(([re]) => re.test(text))?.[1];
  return byId.get(id ?? fallback[place.type])!;
}

# Explora

Explora is a personal project by Athul Saji, made out of my own curiosity. It is not an ATS and it is not a full hiring platform. It is just two concepts I had in my mind, integrated together. The first is an exploration slot for strong evidence candidates keyword screens may miss. The second is a shared sourcing feed where HR and the department head wishlist relevant people early. It is an attempt at sorting a hiring issue I kept coming back to. Strong candidates can be rejected before a human ever sees their evidence, simply because their resume does not use the exact keywords in a job description.

Live app: https://explora-7735b.web.app

## How I found the issue

Out of my own curiosity, I chose research before invention. I looked at what recruiters struggle with, what hiring tools already do, and which good ideas had been explored and then left aside.

That search led me to research by Danielle Li, Lindsey Raymond and Peter Bergman on hiring as exploration. Their work showed a simple problem. Hiring systems mostly exploit what they already know. They favour candidates who look like past successful hires. That feels safe, but the system never learns about uncertain candidates because it rejects them too early. A small amount of exploration can teach the system and surface people it would otherwise miss.

## The shelved idea I revived

The idea I revived was an exploration slot. Most assessment invites still go to the clearest matches. A small share, around 10 to 15 percent, is reserved for uncertain candidates whose evidence looks strong even when their keywords do not match. They are not random picks. They must clear a minimum evidence bar, and a recruiter approves each one with a reason. Outcomes are recorded so the system can learn.

My own connection to this came from psychology. Gestalt psychology says the whole is greater than the sum of its parts. Keywords are only parts. A candidate should be judged on the whole pattern of evidence, experience and outcomes, not rejected on keywords alone.

## What Explora does

1. HR creates a job card for each role and uploads resumes inside it.
2. Explora scores keyword match and evidence separately. Evidence means action words, numbers, results, years, production work, users, scale and related skills.
3. It builds two shortlists. The normal shortlist holds clear matches. The exploration shortlist holds strong evidence candidates the keyword screen may be wrong about.
4. HR can send profiles to the department head, and both sides can see the same evidence.
5. A sourcing feed lets HR and the department head wishlist relevant people early in a shared job specific feed. If that person applies later, Explora recognises them.
6. Outcomes are recorded. A simple logistic regression model in the browser learns small adjustments from those outcomes over time.
7. An Ask AI assistant uses Firebase AI Logic with the Google Gemini Developer API on the free tier, with a transparent local fallback if the model is blocked or slow.

AI suggests. A human approves with a reason. Nobody is auto rejected.

## Honest limits

Explora is a working prototype, not a finished hiring platform. The scoring rules run in app code in the browser. Firebase provides login, database and hosting. In production, scoring would usually move to a server. The research evidence behind exploration comes from counterfactual simulation, not a live deployment of Explora. The embedded LinkedIn style feed is a labelled mock for a future idea, not real LinkedIn data. A connection to an ATS such as Greenhouse is future work and is not built.

## Built with

Plain HTML, CSS and JavaScript. Firebase Authentication, Cloud Firestore and Firebase Hosting on the free Spark plan. PDF.js and Mammoth for reading resume files in the browser. Built with AI assistance from Muse and Claude, directed, corrected and decided by me.

## Running it

Copy firebase config example to firebase config and add your own Firebase project values, then deploy the folder to Firebase Hosting. The live version above already runs.

## About me

I am Athul Saji, a final year MSW student specialising in Human Resource Development and Management at Christ University, Bengaluru, with a first degree in Psychology. I care about how people are judged, where bias enters, and how evidence can make hiring fairer.

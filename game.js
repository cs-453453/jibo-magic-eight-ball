'use strict';

const answers = [
    'It is certain.', 'It is decidedly so.', 'Without a doubt.', 'Yes, definitely.',
    'You may rely on it.', 'As I see it, yes.', 'Most likely.', 'Outlook good.',
    'Yes.', 'Signs point to yes.', 'Reply hazy, try again.', 'Ask again later.',
    'Better not tell you now.', 'Cannot predict now.', 'Concentrate and ask again.',
    'Don’t count on it.', 'My reply is no.', 'My sources say no.', 'Outlook not so good.',
    'Very doubtful.'
];

// Whole replies only, so "no" inside a longer sentence is never taken as an answer.
const YES = new RegExp('^(yes|yeah|yep|yup|sure|sure thing|ok|okay|again|try again|go again|do it again|' +
    'one more|one more time|once more|another|another one)$');
const NO = new RegExp('^(no|no thanks|no thank you|nope|nah|stop|not now|enough|thats enough|that is enough|' +
    'im done|all done|im all done|goodbye|bye|quit)$');

function chooseAnswer(random) {
    return answers[Math.floor(random() * answers.length)];
}

function replayChoice(text) {
    const phrase = text.toLowerCase().replace(/['’]/g, '').replace(/[^a-z]+/g, ' ').trim()
        .replace(/^jibo /, '').replace(/ (please|jibo)$/, '');
    if (YES.test(phrase)) return 'yes';
    if (NO.test(phrase)) return 'no';
    return null;
}

module.exports = { chooseAnswer, replayChoice };

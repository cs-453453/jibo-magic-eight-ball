'use strict';

const jibo = require('jibo');
const BeSkill = require('@be/be-framework').BeSkill;
const game = require('./game');
const settings = require('./settings');
const Stage = require('./answer/stage').Stage;

// For a prompt Jibo listens after: speak() is done when his voice is, while the gesture he adds to a
// question may go on. By default it waits for that gesture too, which kept the microphone closed for seconds.
const THEN_LISTEN = { dispatchComplete: 'TTS' };
const WIGGLE = "<es name='shift_10' layers='Body'/>";
const ANSWER_DELAY = 4000;
// With an animated answer the text is readable before Jibo finishes speaking, so a shorter read time does.
const ANIMATED_ANSWER_DELAY = 2000;
const LISTEN_SECONDS = 12;
const REPLAY_IDLE_MS = 60000;
// Be force-closes a skill after 5 s, so close() must not wait longer than this for the SSM.
const CANCEL_WAIT_MS = 2000;
const PROMPT_WAIT_MS = 10000;
const QUESTION_HINT = 'Ask a yes-or-no question';
const ASK = 'What is your yes or no question?';
const ASK_AGAIN = 'I didn’t hear a question. What is your question?';

// Resolves when the promise settles or after ms, whichever is first; a rejection becomes a resolve.
function waitUpTo(ms, promise) {
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(resolve, ms); });
    return Promise.race([promise.catch(() => {}), timeout]).then(() => clearTimeout(timer));
}

// The recognised text, or '' when Jibo heard nothing usable (garbage and timeouts have another annotation).
function transcriptOf(result) {
    const asr = result.result && result.result.asr;
    const usable = asr && (!asr.annotation || asr.annotation === 'FAST_EOS') && typeof asr.text === 'string';
    return usable ? asr.text.trim() : '';
}

// Stock round action buttons (SDK ActionButton, drawn 264 px wide) and the colours of their presets.
const BUTTON_SIZE = 120;
const BUTTONS = {
    yes: { x: 470, icon: 'ok', colors: [0xA3FF4A, 0x2A7922], caption: 'Yes' },
    no: { x: 810, icon: 'cancel', colors: [0xFD362F, 0x990024], caption: 'No' }
};
const BUTTON_Y = 530;

class EightBall extends BeSkill {
    open() {
        if (this.session) return;
        const session = this.session = { phase: 'opening', view: null, listenOpening: null, waits: new Set(), stage: null,
            style: settings.styleOf(settings.read()), shown: null, replayAlpha: null };
        const views = jibo.face.views;
        const label = (id, x, y, size, color, light) => ({
            type: 'Label', id: id, text: ' ', position: { x: x, y: y },
            targetAnchor: { x: 0.5, y: 0.5 },
            style: { fontFamily: light ? 'Proxima Nova Light' : 'Proxima Nova Soft', fontSize: size, fill: color,
                fontWeight: light ? 'normal' : 'bold', align: 'center', wordWrap: true, wordWrapWidth: 560 }
        });
        const button = choice => ({
            type: 'ActionButton', id: choice, iconSrc: 'core://resources/actionIcons/' + BUTTONS[choice].icon + '.png',
            colors: BUTTONS[choice].colors,
            position: { x: BUTTONS[choice].x - BUTTON_SIZE / 2, y: BUTTON_Y - BUTTON_SIZE / 2 },
            transform: { scaleX: BUTTON_SIZE / 264, scaleY: BUTTON_SIZE / 264 },
            action: { type: views.ActionData.CALLBACK, data: { callback: () => this.choose(session, choice) } }
        });
        const view = session.view = views.createView('View', {
            viewConfig: { type: 'View', id: 'eightball', category: 'gui', ignoreSwipeDown: true, transitionStageOnly: true },
            componentConfigs: [label('title', 640, 145, 42, '#aeb8ff'), label('answer', 640, 310, 65, '#ffffff'),
                label('hint', 640, 438, 37, '#d2d7ff'), label('ask', 640, 640, 45, '#BBC6CA', true),
                label('again', 640, BUTTON_Y, 36, '#BBC6CA', true),
                label('yes-caption', BUTTONS.yes.x, 640, 36, '#BBC6CA', true), label('no-caption', BUTTONS.no.x, 640, 36, '#BBC6CA', true),
                button('yes'), button('no')]
        });
        view.addAction(views.ActionData.CALLBACK, { callback: () => this.leave(session) },
            true, false, views.GESTURE.SWIPE_DOWN);
        views.changeView({ addView: view, transitionOpen: views.TRANSITION.IN, transitionClose: views.TRANSITION.OUT },
            () => {
                this.mountStage(session);
                if (this.session === session && session.phase === 'opening') this.run(session);
            },
            error => this.fail(session, error),
            () => {
                // The SDK opens the view right after this callback without catching, so an error must go to fail() here.
                try {
                    this.mountStage(session);
                    // Drawn before the view fades in, so it does not show the replay buttons first (D28).
                    if (this.session === session && session.phase === 'opening') this.render(session, '8', QUESTION_HINT, false);
                } catch (error) {
                    this.fail(session, error);
                }
            });
    }

    // The animated answer screen goes under the SDK components once the view has a stage (D20).
    mountStage(session) {
        if (this.session !== session || session.stage || !session.style) return;
        if (!global.PIXI || !global.document || !session.view.stage) {
            session.style = null;
            return;
        }
        const stage = session.stage = new Stage({
            PIXI: global.PIXI, document: global.document, view: session.view, style: session.style, log: this.log,
            onReady: () => this.redraw(session),
            onFail: error => this.stageFailed(session, error),
            onReplay: fade => this.fade(session, fade)
        });
        stage.start();
    }

    // Draws the labels again for the state on screen, now that the animated screen is painted or has failed.
    redraw(session) {
        if (this.session === session && session.shown) this.render(session, session.shown.answer, session.shown.hint, session.shown.replay);
    }

    stageFailed(session, error) {
        this.log.warn('Magic Eight Ball: the animated answer screen failed, using plain text', error);
        this.redraw(session);
    }

    // The animated screen when it is painted and working, else null (the plain screen is used).
    animated(session) {
        return session.stage && session.stage.usable() ? session.stage : null;
    }

    // The screen for what is on the display: the live stage while a question is asked, then the one the
    // round started with (null = plain), so a stage that finishes painting mid-round does not take over (D21).
    screen(session) {
        const stage = session.roundStage === undefined ? session.stage : session.roundStage;
        return stage && stage.usable() ? stage : null;
    }

    // True while the animated screen of the coming round is not painted yet: the screen stays empty
    // rather than flash up the plain screen first (D28).
    painting(session) {
        if (session.roundStage !== undefined || !session.style) return false;
        return !session.stage || session.stage.painting();
    }

    // Fades the replay hint and buttons in while the answer moves up.
    fade(session, fade) {
        if (this.session !== session || session.phase !== 'replay') return;
        this.setReplayAlpha(session, fade);
    }

    setReplayAlpha(session, alpha) {
        if (session.replayAlpha === alpha) return;
        session.replayAlpha = alpha;
        ['again', 'yes-caption', 'no-caption', 'yes', 'no'].forEach(id => {
            const component = session.view.getComponentById(id);
            if (component) component.display.alpha = alpha;
        });
        ['yes', 'no'].forEach(choice => {
            const button = session.view.getComponentById(choice);
            if (button) button.lockInput(alpha < 0.6);
        });
    }

    render(session, answer, hint, replay) {
        const view = session.view;
        const stage = this.screen(session);
        const plain = !stage && (replay || !this.painting(session));
        if (session.stage) session.stage.setVisible(stage === session.stage);
        session.shown = { answer: answer, hint: hint, replay: replay };
        const text = (id, value) => { view.getComponentById(id).text = value; };
        // The animated screen draws the answer itself; the labels left are the question hint and the replay hint.
        // While it paints, every label is empty and the buttons are hidden.
        text('title', plain ? 'MAGIC EIGHT BALL' : ' ');
        text('answer', plain ? answer : ' ');
        text('hint', plain ? hint : ' ');
        text('ask', stage && stage.asksBelow() && !replay && session.phase === 'question' ? hint : ' ');
        text('again', stage && replay ? hint : ' ');
        text('yes-caption', replay ? BUTTONS.yes.caption : ' ');
        text('no-caption', replay ? BUTTONS.no.caption : ' ');
        if (stage && replay) stage.replay();
        ['yes', 'no'].forEach(choice => {
            const button = view.getComponentById(choice);
            button.display.visible = replay;
            button.lockInput(!replay);
        });
        session.replayAlpha = null;   // the buttons were just locked or unlocked above
        if (replay) this.setReplayAlpha(session, stage && stage.mode === 'replay' ? 0 : 1);
    }

    run(session) {
        this.round(session).catch(error => this.fail(session, error));
    }

    round(session) {
        session.phase = 'question';
        session.answer = null;
        session.roundStage = undefined;
        this.render(session, '8', QUESTION_HINT, false);
        // Nothing heard: ask once more by voice, as a replay offer would put its buttons over the question screen (D29).
        return this.askOnce(session, ASK)
            .then(question => question || this.askOnce(session, ASK_AGAIN))
            .then(question => {
                if (this.session !== session || session.phase !== 'question') return;
                if (!question) return this.giveUp(session);
                session.phase = 'shaking';
                session.answer = game.chooseAnswer(Math.random);
                let stage = session.roundStage = this.animated(session);
                if (stage) {
                    this.render(session, session.answer, ' ', false);
                    if (!stage.begin(session.answer)) stage = null;
                }
                if (!stage) this.render(session, '8', 'Shaking…', false);
                // The wiggle starts with the scene's t = 0: the ball shakes along with it.
                return this.speakIn(session, 'shaking', WIGGLE)
                    .then(() => this.wait(session, stage ? stage.untilSpeak() : 0))
                    .then(() => {
                        if (this.session !== session || session.phase !== 'shaking') return;
                        session.phase = 'answer';
                        this.render(session, session.answer, ' ', false);
                        return jibo.embodied.speech.speak(session.answer, {}).then(() => {
                            if (this.session !== session || session.phase !== 'answer') return;
                            const delay = stage ? Math.max(ANIMATED_ANSWER_DELAY, stage.untilReplay()) : ANSWER_DELAY;
                            session.timer = setTimeout(() => this.offerReplay(session), delay);
                        });
                    });
            });
    }

    // Speaks the prompt and listens for the question; '' when nothing usable was heard or the round ended.
    askOnce(session, prompt) {
        return this.speakIn(session, 'question', prompt, THEN_LISTEN).then(() => this.listen(session, 'question'));
    }

    // Still no question after asking twice: clear the question hint, say goodbye and close (D29).
    giveUp(session) {
        session.phase = 'goodbye';
        this.render(session, '8', ' ', false);
        return waitUpTo(PROMPT_WAIT_MS, this.speakIn(session, 'goodbye', 'Okay, maybe another time.'))
            .then(() => this.leave(session));
    }

    // Speaks while the session is still in `phase`; resolves at once otherwise.
    speakIn(session, phase, text, options) {
        if (this.session !== session || session.phase !== phase) return Promise.resolve();
        return jibo.embodied.speech.speak(text, options || {});
    }

    // A pause that close() can cut short: its timer is cleared with the session.
    wait(session, ms) {
        if (this.session !== session || !(ms > 0)) return Promise.resolve();
        return new Promise(resolve => {
            const timer = setTimeout(() => { session.waits.delete(timer); resolve(); }, ms);
            session.waits.add(timer);
        });
    }

    offerReplay(session) {
        if (this.session !== session || session.phase !== 'answer') return;
        this.promptReplay(session).catch(error => this.fail(session, error));
    }

    promptReplay(session) {
        session.phase = 'replay';
        this.render(session, session.answer, 'Try again?', true);
        clearTimeout(session.idleTimer);
        session.idleTimer = setTimeout(() => this.leave(session), REPLAY_IDLE_MS);
        session.prompt = jibo.embodied.speech.speak('Want to try again?', THEN_LISTEN);
        return session.prompt.then(() => this.listenForReplay(session, false));
    }

    listenForReplay(session, repeated) {
        return this.listen(session, 'replay', ['yes', 'no']).then(text => {
            const choice = game.replayChoice(text);
            if (choice) return this.choose(session, choice);
            // Say what is expected once; after that only the buttons and the idle exit are left.
            if (repeated || this.session !== session || session.phase !== 'replay') return null;
            session.prompt = jibo.embodied.speech.speak('Say yes or no, or tap a button.', THEN_LISTEN);
            return session.prompt.then(() => this.listenForReplay(session, true));
        });
    }

    listen(session, phase, hints) {
        const isListening = () => this.session === session && session.phase === phase;
        if (!isListening()) return Promise.resolve('');
        const opening = jibo.jetstream.startLocalTurn({
            nluRules: [], sosTimeout: LISTEN_SECONDS, ignoreGlobalRules: true,
            hintPhrases: hints || []
        });
        session.listenOpening = opening;
        return opening.then(turn => {
            if (!isListening()) {
                turn.promise.catch(() => {});
                return '';
            }
            return turn.promise.then(result => transcriptOf(result));
        }).catch(error => {
            if (isListening()) this.log.warn('Magic Eight Ball listening failed', error);
            return '';
        });
    }

    choose(session, choice) {
        if (this.session !== session || session.phase !== 'replay') return;
        session.phase = 'transition';
        clearTimeout(session.idleTimer);
        this.render(session, session.answer, ' ', false);
        if (session.roundStage) session.roundStage.reset();
        Promise.all([waitUpTo(PROMPT_WAIT_MS, session.prompt), waitUpTo(CANCEL_WAIT_MS, this.cancelListen(session))]).then(() => {
            if (this.session !== session || session.phase !== 'transition') return;
            if (choice === 'yes') this.run(session);
            else this.leave(session);
        });
    }

    cancelListen(session) {
        const opening = session.listenOpening;
        session.listenOpening = null;
        if (!opening) return Promise.resolve();
        return opening.then(turn => turn.cancel())
            .catch(error => this.log.warn('Canceling listen failed', error));
    }

    fail(session, error) {
        if (this.session !== session || session.phase === 'leaving') return;
        this.log.warn('Magic Eight Ball failed', error);
        this.leave(session);
    }

    leave(session) {
        if (this.session !== session || session.phase === 'leaving') return;
        session.phase = 'leaving';
        this.exit({ noElementsOfSurprise: true });
    }

    close(done) {
        if (!this.session) { done(); return; }
        const session = this.session;
        this.session = null;
        clearTimeout(session.timer);
        clearTimeout(session.idleTimer);
        session.waits.forEach(timer => clearTimeout(timer));
        if (session.stage) session.stage.destroy();
        const stopSpeech = Promise.resolve().then(() => jibo.embodied.speech.stop())
            .catch(error => this.log.warn('Stopping Magic Eight Ball failed', error));
        Promise.all([waitUpTo(CANCEL_WAIT_MS, this.cancelListen(session)), waitUpTo(CANCEL_WAIT_MS, stopSpeech)])
            .then(() => jibo.face.views.viewStackCleanup())
            .then(() => done(), done);
    }
}

module.exports = EightBall;

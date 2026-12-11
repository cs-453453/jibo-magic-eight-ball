'use strict';

const path = require('path');
const jibo = require('jibo');
const BeSkill = require('@be/be-framework').BeSkill;
const game = require('./game');

const WIGGLE = "<es name='shift_10' layers='Body'/>";
const ANSWER_DELAY = 4000;
const LISTEN_SECONDS = 12;
const REPLAY_IDLE_MS = 60000;
// Be force-closes a skill after 5 s, so close() must not wait longer than this for the SSM.
const CANCEL_WAIT_MS = 2000;
const PROMPT_WAIT_MS = 10000;

// Resolves when the promise settles or after ms, whichever is first; a rejection becomes a resolve.
function waitUpTo(ms, promise) {
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(resolve, ms); });
    return Promise.race([promise.catch(() => {}), timeout]).then(() => clearTimeout(timer));
}

class EightBall extends BeSkill {
    open() {
        if (this.session) return;
        const session = this.session = { phase: 'opening', view: null, listenOpening: null };
        const views = jibo.face.views;
        const label = (id, y, size, color) => ({
            type: 'Label', id: id, text: ' ', position: { x: 640, y: y },
            targetAnchor: { x: 0.5, y: 0.5 },
            style: { fontFamily: 'Proxima Nova Soft', fontSize: size, fill: color,
                fontWeight: 'bold', align: 'center', wordWrap: true, wordWrapWidth: 560 }
        });
        const button = (choice, x) => ({
            type: 'Button', id: choice, position: { x: x, y: 512 },
            assets: [{ id: choice, type: 'texture', src: path.join(__dirname, choice + '.png') }],
            action: { type: views.ActionData.CALLBACK, data: { callback: () => this.choose(session, choice) } }
        });
        const view = session.view = views.createView('View', {
            viewConfig: { type: 'View', id: 'eightball', category: 'gui', ignoreSwipeDown: true, transitionStageOnly: true },
            componentConfigs: [label('title', 145, 42, '#aeb8ff'), label('answer', 310, 65, '#ffffff'),
                label('hint', 438, 37, '#d2d7ff'), button('yes', 419), button('no', 653)]
        });
        view.addAction(views.ActionData.CALLBACK, { callback: () => this.leave(session) },
            true, false, views.GESTURE.SWIPE_DOWN);
        views.changeView({ addView: view, transitionOpen: views.TRANSITION.IN, transitionClose: views.TRANSITION.OUT },
            () => { if (this.session === session && session.phase === 'opening') this.run(session); },
            error => this.fail(session, error));
    }

    render(session, answer, hint, replay) {
        const view = session.view;
        view.getComponentById('title').text = 'MAGIC EIGHT BALL';
        view.getComponentById('answer').text = answer;
        view.getComponentById('hint').text = hint;
        ['yes', 'no'].forEach(choice => {
            const button = view.getComponentById(choice);
            button.display.visible = replay;
            button.lockInput(!replay);
        });
    }

    run(session) {
        this.round(session).catch(error => this.fail(session, error));
    }

    round(session) {
        session.phase = 'question';
        session.answer = null;
        this.render(session, '8', 'Ask a yes-or-no question', false);
        return jibo.embodied.speech.speak('What is your yes or no question?', {})
            .then(() => this.listen(session, 'question'))
            .then(question => {
                if (this.session !== session || session.phase !== 'question') return;
                if (!question) {
                    return this.promptReplay(session, 'I didn’t hear a question. Want to try again?');
                }
                session.phase = 'shaking';
                this.render(session, '8', 'Shaking…', false);
                return jibo.embodied.speech.speak(WIGGLE, {}).then(() => {
                    if (this.session !== session || session.phase !== 'shaking') return;
                    session.phase = 'answer';
                    session.answer = game.chooseAnswer(Math.random);
                    this.render(session, session.answer, ' ', false);
                    return jibo.embodied.speech.speak(session.answer, {}).then(() => {
                        if (this.session !== session || session.phase !== 'answer') return;
                        session.timer = setTimeout(() => this.offerReplay(session), ANSWER_DELAY);
                    });
                });
            });
    }

    offerReplay(session) {
        if (this.session !== session || session.phase !== 'answer') return;
        this.promptReplay(session, 'Want to try again?').catch(error => this.fail(session, error));
    }

    promptReplay(session, prompt) {
        session.phase = 'replay';
        this.render(session, session.answer || '8', 'Try again?', true);
        clearTimeout(session.idleTimer);
        session.idleTimer = setTimeout(() => this.leave(session), REPLAY_IDLE_MS);
        session.prompt = jibo.embodied.speech.speak(prompt, {});
        return session.prompt.then(() => this.listenForReplay(session, false));
    }

    listenForReplay(session, repeated) {
        return this.listen(session, 'replay', ['yes', 'no']).then(text => {
            const choice = game.replayChoice(text);
            if (choice) return this.choose(session, choice);
            // Say what is expected once; after that only the buttons and the idle exit are left.
            if (repeated || this.session !== session || session.phase !== 'replay') return null;
            session.prompt = jibo.embodied.speech.speak('Say yes or no, or tap a button.', {});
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
            return turn.promise.then(result => {
                const asr = result.result && result.result.asr;
                return asr && (!asr.annotation || asr.annotation === 'FAST_EOS') &&
                    typeof asr.text === 'string' ? asr.text.trim() : '';
            });
        }).catch(error => {
            if (isListening()) this.log.warn('Magic Eight Ball listening failed', error);
            return '';
        });
    }

    choose(session, choice) {
        if (this.session !== session || session.phase !== 'replay') return;
        session.phase = 'transition';
        clearTimeout(session.idleTimer);
        this.render(session, session.answer || '8', ' ', false);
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
        const stopSpeech = Promise.resolve().then(() => jibo.embodied.speech.stop())
            .catch(error => this.log.warn('Stopping Magic Eight Ball failed', error));
        Promise.all([waitUpTo(CANCEL_WAIT_MS, this.cancelListen(session)), waitUpTo(CANCEL_WAIT_MS, stopSpeech)])
            .then(() => jibo.face.views.viewStackCleanup())
            .then(() => done(), done);
    }
}

module.exports = EightBall;

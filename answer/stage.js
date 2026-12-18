'use strict';

// Runs one answer-screen style (answer/die.js or answer/story.js) inside the skill's view: mounts
// the scene's layer at the bottom of the view's stage, keeps the clock and the frame loop, and tells
// the skill when to speak and when to offer the replay. Every timer ends in destroy().

const STYLES = { die: './die', story: './story' };
// The ball of the story style fills the screen down to y 640, so no question hint fits under it (D31).
const HINT_UNDER = { die: true, story: false };
const MAX_FRAME_ERRORS = 30;
const RESET_MS = 500;
const SETTLE_MS = 1000;
const FONT = "'Proxima Nova Soft', sans-serif";

class Stage {
    // deps: {PIXI, document, view, style, log, onReady(), onFail(error), onReplay(k 0..1), now(), frame(fn)}; the last two are for tests.
    constructor(deps) {
        this.deps = deps;
        this.now = deps.now || Date.now;
        this.schedule = deps.frame || (fn => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16)));
        this.scene = null;
        this.ready = false;
        this.failed = false;
        this.destroyed = false;
        this.mode = 'idle';
        this.startedAt = this.now();
        this.runAt = 0;
        this.replayStart = 0;
        this.resetAt = 0;
        this.resetSwitched = false;
        this.backFrom = null;
        this.loop = null;
    }

    // Builds the scene and starts the frame loop. Resolves when the textures are painted; a failure
    // marks the stage as failed (the skill then shows its plain screen) and never rejects.
    start() {
        const deps = this.deps;
        try {
            const module = require(STYLES[deps.style]);
            this.scene = module.create({ PIXI: deps.PIXI, document: deps.document, font: FONT });
            deps.view.stage.addChildAt(this.scene.root, 0);
        } catch (error) {
            return Promise.resolve(this.fail(error));
        }
        this.startedAt = this.now();
        this.tick();
        return Promise.resolve(this.scene.prepare()).then(() => {
            if (this.destroyed) return;
            this.ready = true;
            if (this.deps.onReady) this.deps.onReady();
        }, error => this.fail(error));
    }

    fail(error) {
        if (this.failed || this.destroyed) return;
        this.failed = true;
        this.ready = false;
        this.stopLoop();
        this.release();
        if (this.deps.onFail) this.deps.onFail(error);
    }

    // Takes the layer out of the view and frees the scene's textures; the stage is unusable afterwards.
    release() {
        const scene = this.scene;
        this.scene = null;
        if (!scene) return;
        try {
            if (scene.root.parent) scene.root.parent.removeChild(scene.root);
            scene.destroy();
        } catch (error) {
            if (this.deps.log) this.deps.log.warn('Magic Eight Ball: freeing the answer screen failed', error);
        }
    }

    // The skill shows its plain screen for a round decided without this stage, so the layer must not show.
    setVisible(visible) {
        if (this.scene && this.scene.root.visible !== visible) this.scene.root.visible = visible;
    }

    asksBelow() { return HINT_UNDER[this.deps.style] === true; }

    usable() { return this.ready && !this.failed && !this.destroyed; }

    // Still painting its textures: neither ready nor failed nor destroyed.
    painting() { return !this.ready && !this.failed && !this.destroyed; }

    // Starts the reveal for `answer`: t = 0 is the start of Jibo's wiggle. Returns false
    // when the scene cannot show it (the stage is then failed and the skill uses its plain screen).
    begin(answer) {
        if (!this.usable()) return false;
        try {
            this.scene.setAnswer(answer);
        } catch (error) {
            this.fail(error);
            return false;
        }
        this.mode = 'run';
        this.replayStart = 0;
        this.runAt = this.now();
        return true;
    }

    // ms since the wiggle began.
    time() { return this.now() - this.runAt; }
    // The waits below are 0 once the stage is gone, so a caller never sleeps for a screen that is not there.
    untilSpeak() { return this.scene ? Math.max(0, this.scene.speakAt - this.time()) : 0; }
    untilReplay() { return this.scene ? Math.max(0, this.scene.replayAt - this.time()) : 0; }

    // The shown answer moves up to make room for the buttons; the fade of the hint and buttons follows u.
    replay() {
        if (this.mode === 'run') {
            this.mode = 'replay';
            this.replayStart = this.now();
        }
    }

    // After a replay choice: a scene with its own way back (backMs, back()) plays it from the last answer
    // frame; otherwise the answer fades out and the question state fades back in.
    reset() {
        // a failed stage has no scene left: the skill shows its plain screen and nothing is drawn here
        if (!this.scene || (this.mode !== 'run' && this.mode !== 'replay')) return;
        const now = this.now();
        this.backFrom = { t: this.time(), u: this.replayStart ? now - this.replayStart : -1 };
        this.mode = 'reset';
        this.resetAt = now;
        this.resetSwitched = false;
    }

    tick() {
        if (this.loop) return;
        const token = this.loop = {};
        let errors = 0;
        const step = () => {
            if (this.loop !== token) return;
            try {
                this.draw(this.now());
                errors = 0;
            } catch (error) {
                // One bad frame must not stop the screen; many in a row hand over to the plain screen.
                if (++errors === MAX_FRAME_ERRORS) { this.fail(error); return; }
            }
            if (this.loop === token) this.schedule(step);
        };
        this.schedule(step);
    }

    draw(now) {
        const scene = this.scene;
        if (!scene || !this.ready || !scene.root.visible) return;
        if (this.mode === 'idle') {
            scene.idle(now - this.startedAt);
            return;
        }
        if (this.mode === 'reset' && scene.backMs > 0) {
            const ms = now - this.resetAt;
            if (ms < scene.backMs) {
                scene.back(ms, this.backFrom.t, this.backFrom.u);
                return;
            }
            // the way back ends in the question state at rest, so the idle clock starts again at 0
            this.mode = 'idle';
            this.startedAt = now;
            scene.idle(0);
            return;
        }
        if (this.mode === 'reset') {
            const k = (now - this.resetAt) / RESET_MS;
            if (k >= 0.5 && !this.resetSwitched) {
                // The layer is invisible here: hand over to the question state and let the scene finish its
                // blend (a scene settles within a second), so the old answer does not fade back in.
                this.resetSwitched = true;
                const clock = now - this.startedAt;
                scene.idle(clock);
                scene.idle(clock + SETTLE_MS);
                this.startedAt -= SETTLE_MS;
            }
            if (k >= 1) {
                this.mode = 'idle';
                scene.root.alpha = 1;
                scene.idle(now - this.startedAt);
            } else if (k >= 0.5) {
                scene.idle(now - this.startedAt);
                scene.root.alpha = (k - 0.5) * 2;
            } else {
                scene.render(this.time(), this.replayStart ? now - this.replayStart : -1);
                scene.root.alpha = 1 - k * 2;
            }
            return;
        }
        const u = this.mode === 'replay' ? now - this.replayStart : -1;
        scene.render(this.time(), u);
        if (this.mode === 'replay' && this.deps.onReplay) this.deps.onReplay(Math.max(0, Math.min(1, u / scene.replayMs)));
    }

    stopLoop() { this.loop = null; }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.ready = false;
        this.stopLoop();
        this.release();
    }
}

module.exports = { Stage };

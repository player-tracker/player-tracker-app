// Shared screen scaffold: one place for the loading state, the error/refusal banner,
// the RTL/LTR direction and the re-render on language change.

import { h, clear, skeleton, errorBanner, screenHeader } from './ui.js';
import { translator, dirOf, errorText } from './i18n.js';

export function createView(root, ctx, { titleKey, subtitleKey, iconName }) {
  const state = { locale: ctx.locale || 'ar', busy: false, error: null, notice: null };

  const view = {
    root,
    ctx,
    state,
    iconName,
    get locale() {
      return state.locale;
    },
    t(key, vars) {
      return translator(state.locale)(key, vars);
    },
    dir() {
      return dirOf(state.locale);
    },
    setLocale(locale) {
      state.locale = locale;
    },
    /** Localized message for any error thrown by the API. */
    errorText(err) {
      return errorText(state.locale, err);
    },
    header(actions) {
      return screenHeader({
        title: view.t(titleKey),
        subtitle: subtitleKey ? view.t(subtitleKey) : null,
        actions,
      });
    },
    paint(...nodes) {
      clear(root);
      const screen = h('div', { class: 'ptc-screen', attrs: { dir: view.dir(), lang: state.locale } }, ...nodes);
      root.append(screen);
      return screen;
    },
    banner() {
      if (!state.error) return null;
      return errorBanner({
        t: view.t.bind(view),
        err: state.error,
        text: state.error.userText || view.errorText(state.error),
        onRetry: state.error.retry,
      });
    },
    /**
     * Run an async load with the standard skeleton / refusal handling.
     * `paint(data)` renders the loaded screen; throwing inside it is a real bug.
     */
    async run(load, paint) {
      if (state.busy) return;
      state.busy = true;
      state.error = null;
      view.paint(skeleton(view.t.bind(view)));
      try {
        const data = await load();
        state.busy = false;
        paint(data);
      } catch (err) {
        state.busy = false;
        err.retry = () => view.run(load, paint);
        state.error = err;
        view.paint(view.header(), view.banner());
      }
    },
    /** Show a refusal or error banner above an already rendered screen. */
    showError(err, userText) {
      state.error = err || null;
      if (err) err.userText = userText;
      const host = root.querySelector('.ptc-screen');
      const old = host && host.querySelector('.ptc-banner');
      if (old) old.remove();
      if (!err || !host) return;
      host.prepend(view.banner());
    },
    clearError() {
      state.error = null;
      const old = root.querySelector('.ptc-screen .ptc-banner');
      if (old) old.remove();
    },
  };
  return view;
}

export { h, clear };

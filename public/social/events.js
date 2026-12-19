// Stargazing events: meetups anyone can host and others can say they are
// going to. This file is all that loads with the social layer: a section in
// the Account panel and a watch on the address for a shared event
// (#event=<at:// address>). The screens are in events-ui.js and the logic in
// events-core.js; neither is fetched until someone opens one.

const screens = () => import('./events-ui.js');
const failed = (api) => (error) => {
  console.warn('Nightsky: events', error);
  api.ui().panel('Stargazing events', '<p>Couldn’t load this part of Nightsky. Check your connection and try again.</p>');
};

export function init(api) {
  api.registerSection({
    id: 'events',
    title: 'Stargazing events',
    order: 60,
    render(el) {
      el.innerHTML =
        '<p class="ne-intro">Plan a night under the stars with other people, or open one you were invited to.</p>' +
        '<div class="row"><button type="button" class="ne-browse">Browse events</button></div>';
      el.querySelector('.ne-browse').onclick = () => screens().then((ui) => ui.openEvents(), failed(api));
    },
  });

  const shared = () => {
    if (location.hash.startsWith('#event=')) screens().then((ui) => ui.openFromHash(location.hash), failed(api));
  };
  shared();
  window.addEventListener('hashchange', shared);
}

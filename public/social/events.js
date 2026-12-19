// Stargazing events: meetups anyone can host and others can say they are
// going to. This file is all that loads with the social layer: the Events
// page in Settings and a watch on the address for a shared event
// (#event=<at:// address>). The screens are in events-ui.js and the logic in
// events-core.js; neither is fetched until someone opens one.

const screens = () => import('./events-ui.js');
const failed = (api) => (error) => {
  console.warn('Nightsky: events', error);
  api.ui().panel('Stargazing events', '<p>Couldn’t load this part of Nightsky. Check your connection and try again.</p>');
};

export function init(api) {
  api.registerSection({ id: 'events', render: async (page, hub) => {
      const events = await screens();
      if (page.isConnected) await events.renderEvents(page, hub);
    },
  });

  const shared = () => {
    if (location.hash.startsWith('#event=')) screens().then((ui) => ui.openFromHash(location.hash), failed(api));
  };
  shared();
  window.addEventListener('hashchange', shared);
}

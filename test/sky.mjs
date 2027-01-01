// Sets the chart to a place and time, for the tests.
import { chart } from '../web/js/state.js';
import { placeStars } from '../web/js/sky/time.js';

export function setSky(lat, lon, time, { zone = 0, name = 'Test' } = {}) {
  chart.place = { name, lat, lon, zone };
  chart.time = typeof time === 'number' ? time : Date.parse(time);
  placeStars();
}

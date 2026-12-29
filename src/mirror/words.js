// Explains in plain words how much a recording holds on each side of hearing

import { infrasound } from './method'
import { hertz } from './spectrum'

const percent = (share) => {
  const p = share * 100
  if (p >= 99.5) return 'nearly all'
  if (p >= 1) return `${Math.round(p)}%`
  if (p >= 0.1) return `${p.toFixed(1)}%`
  return 'less than 0.1%'
}
const degree = ['Nothing useful', 'A little', 'Some', 'A lot']

export function aboutInfrasound(source) {
  const h = source.holds.infrasound
  if (!h.present && h.together !== undefined) {
    return { amount: 0, title: degree[0], text: 'Below 20 Hz the four capsules don’t move together. That is what wind, shaking and the noise of the equipment do. Pressure in the air would push all of them at once.' }
  }
  if (!h.present) {
    return { amount: 0, title: degree[0], text: 'Below 20 Hz there is only a faint, even noise, which is what the equipment adds by itself.' }
  }
  const change = h.together !== undefined ? ` For ${percent(h.together)} of the time all four capsules are pushed exactly together, which pressure in the air does, and wind or shaking don’t.` : h.moves >= 6 ? ` Its level rises and falls by ${h.moves} dB, so something was happening down there.` : ' Its level stays even, as with flowing water or a machine that runs without a break.'
  return {
    amount: h.amount, title: degree[h.amount],
    text: `${percent(h.share)[0].toUpperCase() + percent(h.share).slice(1)} of the energy in this recording lies below 20 Hz, too low to be heard. It is strongest around ${hertz(h.strongest)}.${change}`,
  }
}

export function aboutUltrasound(source, sensor) {
  const h = source.holds.ultrasound
  const top = source.rate / 2
  const limit = top < 40000 ? ` The file was recorded at ${source.rate / 1000} kHz, so anything above ${hertz(top)} was never stored. Recording at 96 or 192 kHz would show more.` : ''
  if (h.reason === 'geophone') return { amount: 0, title: degree[0], text: 'A geophone feels slow movements, usually up to about 1 kHz. Anything above 20 kHz in its recordings is noise from the equipment.' }
  if (h.reason === 'rate') return { amount: 0, title: degree[0], text: `The file was recorded at ${source.rate / 1000} kHz and stops at ${hertz(top)}, below or right at the edge of ultrasound. Record at 96 or 192 kHz.` }
  if (!h.present && h.agreement !== undefined) return { amount: 0, title: degree[0], text: `Above 20 kHz each of the four capsules records something different, which is what the noise of the equipment looks like. A real sound would reach all of them.${limit}` }
  if (!h.present) return { amount: 0, title: degree[0], text: `Above 20 kHz the level never changes and no tone stands out, which is what equipment noise looks like.${limit}` }
  const whole = h.reach >= top * 0.97
  const reach = whole ? `It can be followed all the way to ${hertz(top)}, where the file ends.` : `It can be followed up to about ${hertz(h.reach)}. Above that there is only even noise.`
  const change = h.agreement !== undefined ? ` The four capsules agree on it by ${Math.round(h.agreement * 100)}%, where noise alone gives about ${Math.max(1, Math.round(h.chance * 100))}%, so it came from outside the recorder.` : h.moves >= 6 ? ` Its level rises and falls by up to ${h.moves} dB, so it is not just equipment noise.` : ''
  const doubt = sensor.high && h.reach > sensor.high * 1.05 ? ` Above ${hertz(sensor.high)} this microphone can no longer be trusted.` : ''
  return {
    amount: h.amount, title: degree[h.amount],
    text: `${reach}${change} It carries ${percent(h.share)} of the energy${h.share < 0.05 ? ', which is normal: high frequencies are nearly always much weaker than low ones' : ''}.${doubt}${limit}`,
  }
}

// What each speed is good for, for the menus
export function speedLabel(kind, speed) {
  if (kind === 'infrasound') return `${speed} times faster: up to ${hertz(infrasound.high * speed)}`
  return `${speed} times slower: 20 to ${20 * speed} kHz`
}

export const speedAdvice = {
  infrasound: {
    4: 'Everything stays below 80 Hz. Needs large speakers or good headphones.',
    8: 'For strong infrasound between 10 and 20 Hz. Better on headphones than on a laptop.',
    16: 'Recommended. 10 Hz is heard at 160 Hz, which most speakers can play.',
    32: 'For very slow movements, around 2 to 10 Hz, and for long recordings.',
  },
  ultrasound: {
    2: 'For sounds between 20 and 40 kHz, close to hearing, such as insects and some birds.',
    4: 'Recommended. Covers 20 to 80 kHz, all that a 192 kHz recording usually holds.',
    8: 'For sounds up to 160 kHz, such as most bats, from an ultrasonic detector.',
    16: 'For very fast calls: every detail lasts 16 times longer.',
    32: 'For studying single clicks. One second becomes half a minute.',
  },
}

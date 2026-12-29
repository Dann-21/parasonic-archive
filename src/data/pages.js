// The page of a recording, at /recording/<number>. The numbers are the ones in
// the archive's table. An entry in recordings.js points here with "page".
//
// "original" is what the microphone recorded. It is only shown on this page
// when it is an audible sound, because audible sounds are not parasonic.

// The seven recordings from the field near Villa Heike share most of their page
const field = ({ text, space, original, time, whole, cut, gain }) => ({
  text,
  space,
  original: { ...original, text: 'The same moment at its own speed and pitch, with traffic, buses and a construction site behind a fence. Most of the song is too high for most people.' },
  mirrorText: 'Only what lies above 20 kHz, played four times slower. 5 kHz here was 20 kHz there. The song also has a part between 16 and 20 kHz, which is left out because some people can hear it.',
  facts: [
    ['Place', 'Dry field with tall grass near Villa Heike, 13055 Berlin. The road is about 150 m away.'],
    ['Date', `10 July 2026, ${time}`],
    ['Species', 'Not seen. The rhythm, phrases of four to five syllables about 2.5 times a second, fits a grey bush-cricket (Platycleis). To be confirmed by a specialist.'],
    ['Recordist', 'Daniel Farrugia'],
    ['Microphone', 'Zoom H3-VR, four capsules, ambisonic, upright'],
    ['Recorder', 'Zoom H3-VR'],
    ['Recorded at', `48 kHz, 24-bit, A-format, ${whole}`],
    ['Editing', `Cut from ${cut}. A-format turned into AmbiX. Nothing else.`],
    ['Mirror', `High-pass 20 kHz, 4 times slower, gain ${gain} dB, the same for all four channels. Parasonic Mirror 1.2.`],
    ['Upper limit', '24 kHz, set by the sample rate. The song of a bush-cricket goes much higher.'],
  ],
  recordist: 'Farrugia, D.',
  year: 2026,
})

// The recordings from the frame of an open window in Milano
const openWindow = ({ text, original, time, whole, cut, gain }) => ({
  text,
  mirrorText: 'Only what lies below 20 Hz, played sixteen times faster. 160 Hz here was 10 Hz there. All four capsules of the microphone are pushed at the same moment, which pressure in the air does and wind or shaking don’t. They are added into one signal.',
  original: { text: 'The same minutes at their own speed and pitch, with the room on one side of the window frame and the outside on the other. The pushes are there too, but too low to hear.', ...original },
  facts: [
    ['Place', 'Frame of an open window, between the inside and the outside of a room. Via Sardegna 56, Milano.'],
    ['Date', `5 July 2026, ${time}`],
    ['Around', 'That evening a piano was played in the same room, and bangs came through the wall from the neighbour, from works of an unknown kind.'],
    ['Source', 'Not settled. As far as the recording shows, the pushes don’t begin together with single notes or bangs, so it stays open which of them belong to the playing, to the works or to something else.'],
    ['Recordist', 'Daniel Farrugia'],
    ['Microphone', 'Zoom H3-VR, four capsules, ambisonic, upright'],
    ['Recorder', 'Zoom H3-VR'],
    ['Recorded at', `48 kHz, 24-bit, A-format, ${whole}`],
    ['Editing', cut],
    ['Mirror', `Band-pass 1 to 20 Hz, 16 times faster, gain ${gain} dB. Parasonic Mirror 1.3.`],
  ],
  recordist: 'Farrugia, D.',
  year: 2026,
})
const windowOriginal = (n, title, bytes, megabytes, gain) => ({ id: `inf-window-milano-${n}-original`, title: `${title}, as recorded`, bytes, audioFile: `https://audio.parasonicarchive.net/Window-Milano-${n}_ARC.wav`, space: { rate: 48000, megabytes, gain } })

// Geophone recordings. Both the recording and its mirror are in the list, so
// their files and titles are in recordings.js, and only the words are here.
const geophone = ({ text, place, date, sides = 1, whole, about, gain, more = [] }) => ({
  text,
  mirrorText: 'Only what lies below 20 Hz, played sixteen times faster. 160 Hz here was 10 Hz there.' + (sides === 2 ? ' Each geophone keeps its own side.' : ''),
  mirrorHint: sides === 2 ? 'Stereo, one geophone on each side, equally loud. The download keeps the difference between them.' : 'One channel, one geophone.',
  original: {
    text: about,
    hint: sides === 2 ? 'Stereo, one geophone on each side, equally loud. The download keeps the difference between them.' : 'One channel, one geophone.',
  },
  facts: [
    ['Place', place],
    ['Date', date],
    ...more,
    ['Recordist', 'Daniel Farrugia'],
    ['Microphone', sides === 2 ? 'Two geophones on the same object, LOM Geofón' : 'Geophone, LOM Geofón'],
    ['Recorder', 'Zoom F4'],
    ['Recorded at', `48 kHz, 24-bit, ${sides === 2 ? 'stereo' : 'mono'}, ${whole}`],
    ['Editing', 'None. The whole recording.'],
    ['Mirror', `Band-pass 1 to 20 Hz, 16 times faster, gain ${gain} dB${sides === 2 ? ', the same for both sides' : ''}. Parasonic Mirror 1.3.`],
  ],
  recordist: 'Farrugia, D.',
  year: 2026,
})

export const pages = {
  'PA-0079': {
    text: 'A mountain stream with a strong current, next to the trail towards the top. The water goes on above 20 kHz: all four capsules of the microphone agree on it, and it comes from the front, as the audible part does.',
    mirrorText: 'Only what lies between 20 and 24 kHz, played four times slower. 5 kHz here was 20 kHz there. It sounds even because countless drops and bubbles burst at once, with single splashes standing out. At most a quarter of it is the recorder’s own noise.',
    space: { rate: 24000, megabytes: 19, gain: 2.79 },
    original: {
      id: 'ult-stream-artavaggio-original',
      title: 'Stream, as recorded',
      bytes: 69120280,
      audioFile: 'https://audio.parasonicarchive.net/Stream-Artavaggio_ARC.wav',
      text: 'The same two minutes at their own speed and pitch, with birds around the water. This is what a person standing there could hear.',
      space: { rate: 48000, megabytes: 6, gain: 0.43 },
    },
    facts: [
      ['Place', 'Trail towards the top of Piani di Artavaggio, Lecco'],
      ['Date', '3 July 2026, 10:46'],
      ['Recordist', 'Daniel Farrugia'],
      ['Microphone', 'Zoom H3-VR, four capsules, ambisonic, upright'],
      ['Recorder', 'Zoom H3-VR'],
      ['Recorded at', '48 kHz, 24-bit, A-format, 8 min 37 s'],
      ['Editing', '2 minutes from the middle, 3:20 to 5:20. A-format turned into AmbiX. Nothing else.'],
      ['Mirror', 'High-pass 20 kHz, 4 times slower, gain 48.5 dB, the same for all four channels. Parasonic Mirror 1.2.'],
      ['Upper limit', '24 kHz, set by the sample rate. The maker states no limit for the microphone.'],
    ],
    recordist: 'Farrugia, D.',
    year: 2026,
  },
  'PA-0080': field({
    text: 'Several bush-crickets in front of the microphone, singing over each other for two minutes. The song is so strong that more than a quarter of all the energy in this recording lies above 20 kHz.',
    space: { rate: 24000, megabytes: 19, gain: 1.7 },
    original: { id: 'ult-bushcrickets-villaheike-1-original', title: 'Bush-crickets, together, as recorded', bytes: 69120284, audioFile: 'https://audio.parasonicarchive.net/BushCrickets-VillaHeike-1_ARC.wav', space: { rate: 48000, megabytes: 6, gain: 0.74 } },
    time: '14:04', whole: '4 min 49 s', cut: '1:00 to 3:00', gain: '27.0',
  }),
  'PA-0081': field({
    text: 'One bush-cricket stands out from the others. Three out of four of its phrases have exactly five syllables.',
    space: { rate: 24000, megabytes: 9, gain: 1.88 },
    original: { id: 'ult-bushcrickets-villaheike-2-original', title: 'Bush-cricket, groups of five, as recorded', bytes: 31680284, audioFile: 'https://audio.parasonicarchive.net/BushCrickets-VillaHeike-2_ARC.wav', space: { rate: 48000, megabytes: 3, gain: 0.94 } },
    time: '14:06', whole: '4 min 49 s', cut: '3:23 to 4:18', gain: '28.0',
  }),
  'PA-0082': field({
    text: 'Singers that start and stop, with silence between them. Most phrases have four syllables.',
    space: { rate: 24000, megabytes: 15, gain: 2.07 },
    original: { id: 'ult-bushcrickets-villaheike-3-original', title: 'Bush-crickets, on and off, as recorded', bytes: 55296282, audioFile: 'https://audio.parasonicarchive.net/BushCrickets-VillaHeike-3_ARC.wav', space: { rate: 48000, megabytes: 5, gain: 2.21 } },
    time: '14:09', whole: '6 min 10 s', cut: '0:05 to 1:41', gain: '46.4',
  }),
  'PA-0083': field({
    text: 'A clear song from one side, in phrases of four or five syllables, with a pause of five seconds in the middle. The four capsules agree on it by 60%, the most of all the recordings from this field.',
    space: { rate: 24000, megabytes: 11, gain: 1.82 },
    original: { id: 'ult-bushcrickets-villaheike-4-original', title: 'Bush-cricket, clear song, as recorded', bytes: 38016284, audioFile: 'https://audio.parasonicarchive.net/BushCrickets-VillaHeike-4_ARC.wav', space: { rate: 48000, megabytes: 3, gain: 0.69 } },
    time: '14:11', whole: '6 min 10 s', cut: '1:48 to 2:54', gain: '43.0',
  }),
  'PA-0084': field({
    text: 'Short songs that answer each other from different directions, between 14° and 50° to the left.',
    space: { rate: 24000, megabytes: 13, gain: 1.93 },
    original: { id: 'ult-bushcrickets-villaheike-5-original', title: 'Bush-crickets, taking turns, as recorded', bytes: 47232284, audioFile: 'https://audio.parasonicarchive.net/BushCrickets-VillaHeike-5_ARC.wav', space: { rate: 48000, megabytes: 4, gain: 0.79 } },
    time: '14:12', whole: '6 min 10 s', cut: '3:06 to 4:28', gain: '43.3',
  }),
  'PA-0085': field({
    text: 'A crowd of bush-crickets behind the microphone and to the left. No single singer stands out.',
    space: { rate: 24000, megabytes: 19, gain: 2.63 },
    original: { id: 'ult-bushcrickets-villaheike-6-original', title: 'Bush-crickets, chorus, as recorded', bytes: 69120284, audioFile: 'https://audio.parasonicarchive.net/BushCrickets-VillaHeike-6_ARC.wav', space: { rate: 48000, megabytes: 6, gain: 2.45 } },
    time: '14:18', whole: '9 min 6 s', cut: '1:40 to 3:40', gain: '46.1',
  }),
  'PA-0086': field({
    text: 'The same chorus nearly three minutes later. Phrases are easier to tell apart, and the song has moved towards straight behind the microphone.',
    space: { rate: 24000, megabytes: 19, gain: 2.79 },
    original: { id: 'ult-bushcrickets-villaheike-7-original', title: 'Bush-crickets, chorus, later, as recorded', bytes: 69120284, audioFile: 'https://audio.parasonicarchive.net/BushCrickets-VillaHeike-7_ARC.wav', space: { rate: 48000, megabytes: 6, gain: 1.72 } },
    time: '14:23', whole: '9 min 6 s', cut: '6:20 to 8:20', gain: '45.1',
  }),
  'PA-0087': openWindow({
    original: { id: 'inf-window-milano-whole-original', title: 'Window, half an hour, as recorded', bytes: 273852533, audioFile: 'https://audio.parasonicarchive.net/Window-Milano-whole_ARC.flac', text: 'The whole recording at its own speed and pitch, turned into stereo. The parts that have a page of their own can be heard from inside there.', hint: 'Plays in stereo, facing the front. The few loudest moments are held back here, not in the download.' },
    text: 'The air of a room next to an open window, over almost 34 minutes, in two minutes. About 300 pushes of pressure pass through it, some alone, most in rows.',
    time: '19:32', whole: '33 min 42 s', cut: 'None. The whole recording.', gain: '28.3',
  }),
  'PA-0088': openWindow({
    original: windowOriginal(1, 'Window, a single push', 69120284, 6, 0.52),
    text: 'One push of air at 8 Hz, which swings on for about two seconds. The room and its open window ring like the neck of a bottle.',
    time: '19:32', whole: '33 min 42 s', cut: 'Cut from 0:20 to 2:20. Nothing else.', gain: '28.3',
  }),
  'PA-0089': openWindow({
    original: windowOriginal(2, 'Window, the strongest row', 69120286, 6, 0.44),
    text: 'Two long rows of pushes at around 15 Hz, a little over half a second apart. No other rows that evening are as strong.',
    time: '19:39', whole: '33 min 42 s', cut: 'Cut from 7:10 to 9:10. Nothing else.', gain: '29.7',
  }),
  'PA-0090': openWindow({
    original: windowOriginal(3, 'Window, ten in a row', 69120288, 6, 0.5),
    text: 'Ten pushes in five and a half seconds, with quieter ones before and after.',
    time: '19:55', whole: '33 min 42 s', cut: 'Cut from 23:40 to 25:40. Nothing else.', gain: '39.4',
  }),
  'PA-0091': openWindow({
    original: windowOriginal(4, 'Window, ten and seven', 80640288, 7, 0.38),
    text: 'Ten pushes, about 0.7 seconds apart, a pause of five seconds, and seven more. Something similar follows a minute later.',
    time: '19:59', whole: '33 min 42 s', cut: 'Cut from 26:52 to 29:12. Nothing else.', gain: '34.7',
  }),
  'PA-0092': openWindow({
    original: windowOriginal(5, 'Window, three rows', 63360288, 5, 0.52),
    text: 'Three rows of seven or eight pushes, about fifteen seconds apart.',
    time: '20:03', whole: '33 min 42 s', cut: 'Cut from 31:20 to 33:10. Nothing else.', gain: '38.5',
  }),
  'PA-0093': openWindow({
    original: windowOriginal(6, 'Window, at night', 69120286, 6, 0.38),
    text: 'The same window later that evening. The room is nearly still, and one row of nine pushes stands out.',
    time: '22:14', whole: '18 min 35 s', cut: 'Cut from 7:05 to 9:05. Nothing else.', gain: '40.0',
  }),
  'PA-0094': geophone({
    text: 'A metal shed door in the wind, felt by two geophones. The door has low notes of its own, first mainly at 11.4, 19.6 and 25 Hz. At 2:50 they move to about 10, 14 and 22 Hz, as if something in the door had shifted.',
    about: 'What the metal carries, at its own speed and pitch. Between a third and almost half of the energy lies below 20 Hz, where the mirror begins.',
    place: 'Metal door of a shed at Villa Heike, 13055 Berlin', date: '10 July 2026', sides: 2, whole: '4 min 49 s', gain: '8.8',
  }),
  'PA-0095': geophone({
    text: 'A metal sculpture on the edge between the villa, the road and the field behind, felt by two geophones. Passing traffic makes it hum. After almost a minute and a half a part of it begins to swing, at exactly 4.5 Hz, and needs about three minutes to come to rest. In this swing the two sides move against each other: when one goes forward, the other goes back.',
    about: 'What the metal carries, at its own speed and pitch: the traffic, and the hum of the sculpture at 31.5 Hz.',
    place: 'Metal sculpture at Villa Heike, 13055 Berlin, between the house, the road and the field', date: '10 July 2026', sides: 2, whole: '4 min 36 s', gain: '3.4',
    more: [['Source', 'What made the sculpture swing was not seen. A steady tone at 17.4 Hz, from about 0:45 to 3:40, is probably a motor nearby.']],
  }),
  'PA-0096': geophone({
    text: 'A train ride through the underside of a seat. The train stops twice, at about 4:30 and 6:45. While it stands, only the motor is left, turning 13.3 times a second. Each time the train pulls away, its tones climb together with its speed.',
    about: 'What the seat carries, at its own speed and pitch.',
    place: 'Under a seat, train from Grünbach am Schneeberg to Wiener Neustadt', date: '17 August 2026, 14:11', whole: '12 min 41 s', gain: '10.8',
    more: [['Source', 'Supposed from the sound: a diesel motor at 800 turns a minute while standing, with its strongest tone at 40 Hz.']],
  }),
  'PA-0097': geophone({
    text: 'A little over a minute on a train, through a table. Here most of the vibration can be heard. About a fiftieth of it lies below 20 Hz, where the table sways with the carriage.',
    about: 'What the table carries, at its own speed and pitch.',
    place: 'On a table, train from Milano Lambrate to Zürich', date: '6 September 2026', whole: '1 min 15 s', gain: '15.9',
  }),
}

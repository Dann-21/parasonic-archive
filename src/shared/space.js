// Plays an ambisonic sound on headphones and lets the listener turn inside it.
// Eight unmoving loudspeakers are placed around the head, at the corners of a
// cube. Turning changes what each of them plays, not where it stands.

const C = Math.sqrt(1 / 3)
const corners = [1, -1].flatMap((x) => [1, -1].flatMap((y) => [1, -1].map((z) => [x * C, y * C, z * C])))
const SHARP = Math.sqrt(3) // keeps most of the energy in the right direction
const LEVEL = 0.25
const CHUNK = 1 // seconds
const AHEAD = 4 // chunks that are always ready

// "angle" is how far the listener has turned to the left, in radians
export function buildSpace(context) {
  const input = new ChannelSplitterNode(context, { numberOfOutputs: 4 })
  const output = new GainNode(context)
  const gains = corners.map(([x, y, z]) => {
    // x is front, y left and z up; the browser has right, up and back
    const speaker = new PannerNode(context, { panningModel: 'HRTF', distanceModel: 'linear', positionX: -y, positionY: z, positionZ: -x })
    speaker.connect(output)
    return Array.from({ length: 4 }, (_, channel) => {
      const gain = new GainNode(context, { gain: 0, channelCount: 1, channelCountMode: 'explicit' })
      input.connect(gain, channel).connect(speaker)
      return gain
    })
  })
  function turn(angle, soft = true) {
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    corners.forEach(([x, y, z], i) => {
      const values = [1, SHARP * (y * cos + x * sin), SHARP * z, SHARP * (x * cos - y * sin)]
      values.forEach((v, channel) => {
        const { gain } = gains[i][channel]
        if (soft) gain.setTargetAtTime(v * LEVEL, context.currentTime, 0.03)
        else gain.value = v * LEVEL
      })
    })
  }
  turn(0, false)
  return { input, output, turn }
}

// Plays piece by piece, so that a long sound never has to fit in memory twice.
// "read(from, count)" gives the four channels of one piece.
export class SpacePlayer {
  constructor(context, { rate, frames, read, onEnd, gain = 1.5 }) {
    Object.assign(this, { context, rate, frames, read, onEnd })
    this.space = buildSpace(context)
    this.space.output.gain.value = gain
    this.space.output.connect(context.destination)
    this.sources = new Set()
    this.round = 0
    this.from = 0
    this.zero = null
    this.next = 0
    this.closed = false
  }

  get frame() {
    if (this.zero === null) return this.from
    return Math.min(this.frames, Math.max(this.from, this.from + (this.context.currentTime - this.zero) * this.rate))
  }

  async fill() {
    const { round, context, rate } = this
    if (this.busy === round) return
    this.busy = round
    while (this.next < this.frames && this.sources.size < AHEAD) {
      const at = this.next
      const count = Math.min(Math.round(CHUNK * rate), this.frames - at)
      const channels = await this.read(at, count)
      if (round !== this.round || this.closed) return
      const buffer = new AudioBuffer({ numberOfChannels: 4, length: count, sampleRate: rate })
      channels.forEach((x, c) => buffer.copyToChannel(x, c))
      // starts on a whole sample, or the joints between the pieces would be heard
      if (this.zero === null) this.zero = Math.ceil((context.currentTime + 0.06) * rate) / rate
      const time = this.zero + (at - this.from) / rate
      const source = new AudioBufferSourceNode(context, { buffer })
      source.connect(this.space.input)
      source.onended = () => {
        if (round !== this.round) return
        this.sources.delete(source)
        source.disconnect()
        if (this.next >= this.frames && this.sources.size === 0) {
          this.stop(0)
          this.context.suspend()
          this.onEnd()
        } else this.fill()
      }
      source.start(time)
      this.sources.add(source)
      this.next = at + count
    }
    this.busy = null
  }

  stop(frame) {
    this.round += 1
    this.sources.forEach((s) => { s.onended = null; s.stop(); s.disconnect() })
    this.sources.clear()
    this.from = frame
    this.next = frame
    this.zero = null
    this.busy = null
  }

  async play() {
    await this.context.resume()
    if (!this.closed) await this.fill()
  }

  pause() {
    return this.context.suspend()
  }

  async seek(fraction) {
    this.stop(Math.min(this.frames - 1, Math.floor(fraction * this.frames)))
    if (this.context.state === 'running') await this.fill()
  }

  turn(angle) {
    this.space.turn(angle, this.context.state === 'running')
  }

  close() {
    this.closed = true
    this.stop(0)
    this.context.close()
  }
}

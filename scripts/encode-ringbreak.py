"""Pack Mandarin SAPI takes into one seekable radio track with per-cue timestamps."""
import json
from pathlib import Path
import sys
import wave

import lameenc
import numpy as np
from scipy import signal

dest = Path(__file__).resolve().parents[1] / 'games/assets/ringbreak'
bank = dest / 'radio.json'
lines = json.loads(bank.read_text('utf8'))
sr = 22050
segments = []
at = 0
for name, (speaker, line, *_) in lines.items():
    with wave.open(str(Path(sys.argv[1]) / (name + '.wav')), 'rb') as src:
        assert src.getnchannels() == 1 and src.getsampwidth() == 2 and src.getframerate() == sr
        raw = np.frombuffer(src.readframes(src.getnframes()), dtype='<i2') / 32768
    stem = np.where(np.abs(raw) > .003)[0]
    raw = raw[max(0, stem[0]-640):stem[-1]+1200]
    bot = speaker == 'bot'
    if bot:
        raw = signal.resample_poly(raw, 20, 21)
    v = signal.sosfilt(signal.butter(2, (230 if bot else 160, 6900 if bot else 5400),
                                   btype='bandpass', fs=sr, output='sos'), raw)
    v *= .108 / max(.001, np.sqrt(np.mean(v*v)))
    v += np.roll(v, 63 if bot else 317)*(.24 if bot else .131)
    v = np.tanh(v*1.77)*.776
    n = len(v)
    segments.append(np.pad(v, (int(.2*sr), int(.28*sr))))
    lines[name] = [speaker, line, round(at/sr+.158, 3), round(n/sr+.189, 3), *lines[name][4:]]
    at += len(segments[-1])
enc = lameenc.Encoder()
enc.set_in_sample_rate(sr)
enc.set_channels(1)
enc.set_bit_rate(56)
enc.set_quality(2)
track = enc.encode(np.int16(np.concatenate(segments)*32767).tobytes()) + enc.flush()
(dest / 'radio.mp3').write_bytes(track)
bank.write_text('{\n' + ',\n'.join(f'  "{k}": {json.dumps(v,ensure_ascii=False)}' for k, v in lines.items())+'\n}\n', 'utf8', newline='\n')
print(f'{len(lines)} cues, {at/sr:.1f}s, {len(track)/1048576:.2f} MiB')

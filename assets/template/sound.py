"""صوت المقطع: المؤثرات تجي من cues.json (يكتبه render.mjs --lint من نفس كود الحركة) وهنا بس اللي زيادة
python scripts/finish.py يشغّله لحاله"""
import sys; sys.path.insert(0, 'scripts')
from sfxkit import Mix, when

m = Mix()                       # voice.* و cues.json من مجلد الشغل
m.cues()                        # كل cue() و kw() و sign() والانتقالات
# m.put('splash', when('بتشد'), -13)                 # مؤثر زيادة على كلمة
# m.bed('sea', -33)                                  # خلفية خفيفة: sea أو room
m.save()

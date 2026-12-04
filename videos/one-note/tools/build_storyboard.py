import hashlib
import json
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
FPS = 30
SEQUENCES = [
    ('Home was 404', ['home', 'status', 'done']),
    ('One tiny change', ['tiny', 'second-fold', 'answer-slot']),
    ('You got this', ['trust', 'sent', 'receipt']),
    ('Before we send', ['first', 'graze', 'moving-exit', 'room-gone']),
    ('Send everything', ['transmit', 'four-fixes', 'wrong-end']),
    ('Somebody heard it', ['small-note', 'shelf-answer', 'gruff-waits']),
    ('Make room', ['make-place', 'everybody', 'still-here']),
    ('Autocomplete, together', ['wrong-chair', 'leave-room', 'extra-note']),
]
DRAMA = {
    'home': ('Establish', 'Tender expectation', 'Loose lead between the two friends', 'No move: the shared relationship is the new information.'),
    'status': ('Pressure', 'Uncertain hope', 'The CRT status plane at frame right', 'Cut closer because their shared gaze has selected the screen.'),
    'done': ('Power', 'Unearned certainty', 'The single completion receipt', 'Search and push begin because Hype has declared a result worth inspecting.'),
    'tiny': ('Detail', 'Protective precision', 'Fingertip touching the small control', 'Static detail makes the microscopic adjustment readable.'),
    'second-fold': ('Pressure', 'Polite displacement', 'Leading paper fold and the place Remi vacates', 'A tabletop view reveals the next fold taking real space.'),
    'answer-slot': ('Impact', 'Proudly mistaken satisfaction', 'Paper covering the answer slot', 'Return wide to reveal the consequence, then let the flap finish.'),
    'trust': ('Aftermath', 'Sincere but absent encouragement', 'Tally, then the empty space he leaves', 'Camera refuses to follow: the absence is the new information.'),
    'sent': ('Power', 'Confident reassurance', 'Unread receipt held as evidence', 'Hold the evidence and the failure to inspect it in the same shot.'),
    'receipt': ('Reaction', 'A small confident retreat', 'The completely blank reverse', 'Cut closer only when the turn promises an answer.'),
    'first': ('Power', 'Safety through preparation', 'Patch at the clean starting edge', 'No push: the paper moves without waiting for the speaker.'),
    'graze': ('Pressure', 'The beginning slipping away', 'Instructions landing just ahead of the camera', 'Travel follows the route Patch has selected; falls reveal the plan completing itself.'),
    'moving-exit': ('Shift', 'Quiet solidarity inside the absurdity', 'The existing route tip, then the two sitting ink figures', 'The route itself extends and pulls the view; no unmotivated decorative line.'),
    'room-gone': ('Impact', 'The cost of being helpful', 'Paper above the lamps, then Gruff retrieving a cord', 'Wide reveal is earned by the expanding plan, not a new axis.'),
    'transmit': ('Action', 'Furious collective optimism', 'The greeting being offered toward the terminal', 'Shared view keeps their urgent intention readable before the split.'),
    'four-fixes': ('Pressure', 'Everybody being useful at once', 'One staggered focal hit in one panel at a time', 'Only local panel motion serves each attempted fix; no whole-frame pulse.'),
    'wrong-end': ('Break', 'Authority undone by a tiny fact', 'The air gap between rectangular plug and round socket', 'Locked macro exposes geometry; the editor interrupts motion to let the audience see it.'),
    'small-note': ('Shift', 'Courage made small', 'Fuzz hand choosing not to launch a solo', 'No camera move: restraint and a decaying note must carry the moment.'),
    'shelf-answer': ('Shift', 'Being heard by someone nearby', 'Fuzz listening, then turning away from the CRT', 'The eyeline changes because the actual answer came from the shelf.'),
    'gruff-waits': ('Reaction', 'Patient acceptance', 'Gruff cable-loop hand holding slack', 'Matched coverage is motivated by Fuzz having finished listening.'),
    'make-place': ('Action', 'Care becomes useful', 'The instruction sheet becoming a seat', 'The camera follows the useful fold, not an abstract declaration.'),
    'everybody': ('Reveal', 'Belonging without crowding', 'MAKE ROOM, then its label, then the waiting pile', 'The title literally yields space before the pile/deal camera can take focus.'),
    'still-here': ('Aftermath', 'The room has not abandoned them', 'The familiar exit and the returned loose cable end', 'Matching the earlier empty view gives the return meaning.'),
    'wrong-chair': ('Detail', 'Kindness interrupting too early', 'The unfinished phrase, then the little chair', 'A shared view lets the wrong practical answer arrive without losing the lead.'),
    'leave-room': ('Release', 'People waiting for one another', 'Shared open space between the grounded performers', 'A small crane settle gathers the editorial representatives, then yields to the voices.'),
    'extra-note': ('Exit', 'Affection for an incurable soloist', 'Gruff already expecting Fuzz, then the clean signature', 'The reaction finishes before the emblem begins its contraction.'),
}
NOTES = {
    'home': {
        'camera': '32mm low wide, house-side axis. Locked composition; no decorative drift. Friends left, terminal right, booth left and cable exit right remain legible.',
        'beats': [(60, 'Let the room, two friends and yellow lead read together.'), (150, 'Fuzz offers the lead; Gruff steadies the cart. One modest plug contact.'), (180, 'They wait. Keep the expectation before the insert.')],
        'transition': 'Eyeline-motivated hard cut to B, not a zoom-through into an invented 3D room.',
        'layers': ['Clean room/cart plate', 'Fuzz and Gruff body/occlusion mattes', 'Separate Fuzz LCD and tube emission', 'Floor/contact shadows', 'Foreground cable'],
        'coverage': 'Approved composition A; still only. A new restrained two-character action take is required.',
        'poster': 'openingWide',
    },
    'status': {
        'camera': '65mm closer view B on the same side of the axis. Keep CRT and Fuzz LCD independently readable; focus must not turn the status into a blur.',
        'beats': [(40, '404 is familiar. Let it read.'), (90, '200 OK appears. The tiny musical flourish cuts out.'), (120, '404 returns; preserve the puzzled gap.')],
        'transition': 'Hard cut from uncertainty to the ceremonial certainty of the receipt.',
        'layers': ['Matched terminal/body plate', 'CRT screen plane and bezel holdout', 'Fuzz LCD plane, separate from speaker', 'Tubes and practical light emission'],
        'coverage': 'Approved composition B plus static display-plane study. New body movement and moving mask tracking remain unapproved.',
        'poster': 'openingInsert',
    },
    'done': {
        'camera': 'A completion receipt is the hero, not a levitating performer. Searching light → left-side push → lift/hover/reseat; lock the camera after the push.',
        'beats': [(34, 'Light searches three stations and finds the receipt.'), (66, 'Push f40–58; receipt rises f56–66.'), (124, 'Hype records his certainty; a local voice indicator follows actual dry speech. Two contour passes.'), (142, 'Receipt and annotation reseat together.'), (172, '30f true settled hold.'), (210, 'Tally asks where 404 went. Leave the thought, not another effect.')],
        'transition': 'A tiny practical control click leads into the next detail; no music carries the boast over its reaction.',
        'layers': ['Clean desk/receipt slot', 'Receipt face/edge and same-camera annotation', 'Height-dependent shadow', 'Single spotlight/light pool', 'Local voice-history indicator from dry dialogue'],
        'coverage': 'New receipt, desk and Hype coverage required. The displayed booth image is a location reference, not a finished performance.',
    },
    'tiny': {
        'camera': '85mm control detail, close enough that a genuinely small dial movement reads. Hold the fingertip before and after the adjustment.',
        'beats': [(60, 'Hype: It says okay. Remi studies the smallest possible adjustment.'), (135, 'Remi: One tiny change. Dial moves once; one absurd drawn impact, then the real click.'), (210, 'First fold emerges. Remi smooths it as if this has solved the problem.')],
        'transition': 'Cut on the physical leading fold to the paper at desk height.',
        'layers': ['Control/hand plate', 'Dial/hand holdout', 'One Sakuga burst, cleared before rest', 'Paper leading edge and contact shadow'],
        'coverage': 'New Remi/control performance needed. The current picture only references the paper-feed staging.',
    },
    'second-fold': {
        'camera': '50mm low tabletop three-quarter. Frame the empty place Remi is about to step into, not just a printer mouth.',
        'beats': [(75, 'One neat fold; Remi smooths it.'), (150, 'Another fold takes the space he vacates. Return the same short waiting motif.'), (210, 'Just making room for the answer. Remi admires the layout while the paper keeps going.')],
        'transition': 'Follow the continuing paper sound into the wider consequence; do not add a second graphic impact.',
        'layers': ['Printer/cart plate', 'Connected paper strip and fold shadows', 'Remi body/hand holdouts', 'Separate printer status lamp, if present'],
        'coverage': 'The existing paper-feed trial is a candidate only; verify continuous strip topology and replace its late collapse.',
    },
    'answer-slot': {
        'camera': 'Return to the established wide, not a new opposite-side room. Paper neatly masks the intended answer slot while characters remain readable.',
        'beats': [(100, 'The beautifully organized plan covers the answer slot.'), (200, 'Remi admires the neatness. Music stops.'), (240, 'One last paper flap continues alone. Give the audience the delayed joke.')],
        'transition': 'Cut after the final flap, not on it; let Tally inherit a quiet room.',
        'layers': ['Wide room plate', 'Foreground paper with real alpha', 'Body/cable holdouts', 'CRT and Fuzz display masks wherever visible'],
        'coverage': 'New moderate-takeover wide needed. The larger paper-room keyframe is an escalation target, not this exact coverage.',
        'poster': 'paperRoom',
    },
    'trust': {
        'camera': '50mm medium with open space toward the cable exit. Do not pan after Tally; hold the place he leaves.',
        'beats': [(75, 'You got this. The encouragement is sincere.'), (165, 'I will check the other end. He follows the cable right and leaves frame.'), (210, 'Hold the empty place; the others have not noticed the distinction.')],
        'transition': 'Stay on the abandoned space before cutting to Hype, who assumes the task is complete.',
        'layers': ['Locked doorway/cable-route plate', 'Tally body/occlusion matte', 'Trailing cable with slack', 'Practical light masks only where hardware exists'],
        'coverage': 'New Tally staging/exit take required; the sheet is an acting reference only.',
    },
    'sent': {
        'camera': '75mm receipt-and-face medium. Hype gives a tiny local receipt the weight of delivery confirmation; keep his eyes away from the connection.',
        'beats': [(50, 'Hype presents the unread receipt: Sent.'), (125, 'Remi asks whether it answered.'), (180, 'Hype searches the receipt, then decides to inspect its other side.')],
        'transition': 'Cut closer on the deliberate receipt turn, maintaining hand and paper orientation.',
        'layers': ['Hype plate', 'Receipt front/back and finger holdout', 'Local recording lamp, not a network-success overlay'],
        'coverage': 'New Hype/receipt take and reverse needed; no generated network success is allowed.',
    },
    'receipt': {
        'camera': '100mm insert on the empty reverse, with enough character in the hand hesitation. Do not rush to an explanatory reaction caption.',
        'beats': [(65, 'He turns it over slowly. Nothing on this side either.'), (115, 'Not in words.'), (150, 'One isolated Clacker tick; no musical rescue.')],
        'transition': 'Let the tick decay, then cut to Patch preparing to solve the silence with a plan.',
        'layers': ['Blank receipt reverse', 'Finger/edge mattes and soft contact shadow'],
        'coverage': 'New blank-back insert required. No text needs to be invented on the receipt.',
    },
    'first': {
        'camera': '65mm medium at the edge of the paper. Patch has room to start, but the plan quietly continues through the composition.',
        'beats': [(70, 'Patch considers the send. A biscuit rattles inside the talkback box.'), (155, 'I could send it. First, a short plan. Let First be a reassuring choice.'), (210, 'The paper advances without waiting for the introduction.')],
        'transition': 'Patch points into the plan; match that direction into the grazing paper camera.',
        'layers': ['Patch/desk plate', 'Paper foreground and body holdouts', 'Talkback mechanism, not an invented human mouth'],
        'coverage': 'Patch identity/coverage still needs a personally verified design source and new staging; displayed paper is context only.',
    },
    'graze': {
        'camera': 'Constructed 2.5D paper world: steep grazing travel plus raised instruction slips, not a flat still with a fake orbit. Focus advances with the route.',
        'beats': [(150, '150f graze grammar: overlapping raised instructions fall onto height-dependent same-shape shadows.'), (210, 'We begin here. Remi moves here a little. The start shifts just before Patch reaches it.'), (240, 'Settle onto a common paper plane, with the route line already present for the carry.')],
        'transition': 'One shared coordinate handoff into the existing route line. Crossfades, if needed, overlap at least 8f; no black seam.',
        'layers': ['Clean paper terrain', 'Raised instruction faces and height-dependent shadows', 'Shared route line', 'Controlled focal-plane blur, not text blur everywhere'],
        'coverage': 'New paper detail textures and constructed planes required. Existing takeover still does not prove grazing travel.',
    },
    'moving-exit': {
        'camera': 'One continuous line-led pan, with the pen tip held near 77% screen width. Keep the line sharp while background motion blur follows velocity.',
        'beats': [(56, 'The route reaches its end, pauses and extends from its existing endpoint.'), (112, '1920px pan over 56f: line growth stays coupled to camera travel.'), (166, 'Frame closes at f136 before its contents appear; the drawn performer finds the moving exit and sits beside a friend.'), (210, 'At least 24f genuine rest. Pen tip disappears; preserve the small sitting joke.')],
        'transition': 'Hard cut from the tiny paper world to the physical wide consequence; no second line-carry elsewhere.',
        'layers': ['3840px shared paper world', 'Route stroke and separate sharp pen tip', 'Independent walking/sitting ink actors', 'Frame contents revealed only after closure'],
        'coverage': 'New editable ink scene required; no existing character clip can substitute for its causal drawing action.',
    },
    'room-gone': {
        'camera': '28mm wide from the same house-side axis. Reveal the vertical paper scale while keeping the terminal right and booth left; do not reverse the room.',
        'beats': [(55, 'The connected paper plan has reached above the lamps.'), (135, 'Send the good bit. Which good bit? Gruff retrieves a cable from the plan edge.'), (180, 'A hanging fold gives one small late peel. No one acknowledges the absurd scale.')],
        'transition': 'A confident musical entrance cuts across the final doubt, not another visual wipe.',
        'layers': ['New paper-room plate', 'Foreground/overhead connected paper matte', 'Crew body and cable holdouts', 'Fuzz LCD, tubes and practical lamp masks', 'Paper shadow receivers'],
        'coverage': 'Fresh paper-room keyframe, personally inspected; staging candidate only. Exact topology, scale and action need a short motion test.',
        'poster': 'paperRoom',
    },
    'transmit': {
        'camera': '40mm shared medium toward the terminal. Confidence is the action; no extra global shake or invented transmission beam.',
        'beats': [(35, 'They collect their best greeting with ceremonial urgency.'), (95, 'An intact C / Hold the Wrong End hook erupts as the message is offered.'), (120, 'The panel split arrives on a measured musical accent, not a guessed BPM grid.')],
        'transition': 'Hard cut into four panels. Keep this musical passage reversible until phrase audition.',
        'layers': ['New shared terminal performance', 'Local message/receipt elements', 'Display masks only, no proof of internet connectivity'],
        'coverage': 'New ensemble transmission coverage required; current room image is context only.',
        'poster': 'paperRoom',
    },
    'four-fixes': {
        'camera': 'Four independent panels; only one heavy attention hit at a time. Do not crop one performance four ways.',
        'beats': [(62, 'Major events TL6, BL14, TR25, BR33, TL37, BL44, TR49, BR56; receipt, dial, cable hunt and prepared phrase.'), (90, '28f shared terminal-state hold; Hype is interrupted before he can finish Already—.')],
        'transition': 'Smash to the single connector detail and cut the music. The new frame must be immediately legible.',
        'layers': ['Four independently timed performances', 'Four panel mattes and contrasting local exposure', 'Independent local display/control masks'],
        'coverage': 'All four panel performances remain to be made. Current paper image does not represent a completed split screen.',
    },
    'wrong-end': {
        'camera': '100mm macro, gentle booth-side angle. Hold both rectangular RJ45 tip and round audio jack in focus with an unmistakable air gap.',
        'beats': [(45, 'Cable approaches the wrong circular socket; it never fits.'), (112, '67f exact freeze: short pause signal, 10f rough circle, 6f arrow shaft/3f head and one hardware annotation.'), (134, '22f compensated smootherstep thaw; cable eases away, then fully brakes.'), (180, '46f rest, one cable clink, silence before Fuzz.')],
        'transition': 'Cut out of the frozen authority into an ordinary, vulnerable Fuzz close view. Do not fill the cut with music.',
        'layers': ['New clean connector/panel plate', 'Cable and socket holdouts', 'Source-time freeze/remap', 'Separate rough circle, arrow shaft/head and label', 'No display mask invented on metal sockets'],
        'coverage': 'Fresh original macro plus a new 8s/360p continuous motion trial. Twelve chronological samples and four closest-approach/end details inspected: rectangular connector and round socket remain distinct with a visible gap. Not the final 6s freeze/ink edit or a 720p selection.',
        'poster': 'wrongEnd',
    },
    'small-note': {
        'camera': '65mm close view, Fuzz left with Gruff in the shared room. Lock the camera and let the aborted solo intention register through the hand.',
        'beats': [(65, "At +0.25s: I've got one. Absolute soloist confidence; no laugh or apology. The hand nearly launches a solo, then rests."), (150, 'At +2.9s one low E from the amplifier body; it decays for 2.1s. Yardstick strings cannot vibrate: there are none.'), (180, 'Keep the remaining room silence. LCD wake is small and localized.')],
        'transition': 'Stay with Fuzz for the offscreen answer; do not reveal the shelf friend first.',
        'layers': ['Fuzz/Gruff performance plate', 'Separate Fuzz LCD and tube emission', 'Foreground paper occlusion', 'No Gruff screen/LED mask'],
        'coverage': 'Fresh stringless listening two-shot v2 is a framing candidate. The existing ff03 plate is separately reviewed; neither proves the new action.',
        'poster': 'listening',
    },
    'shelf-answer': {
        'camera': 'Same Fuzz-side listening axis. Begin on him, not the speaker. One small eyeline handoff from the terminal toward the nearby shelf.',
        'beats': [(45, 'At local +0.25s the shelf voice asks Again? Fuzz initially credits the computer.'), (120, "At +2s: That's the one. Plug another in. He never doubts the note or laughs; the nearby voice redirects his attention."), (210, 'At +4.7s: I liked that one. Hold the listening before Gruff replies; timings remain provisional until revised dialogue fits.')],
        'transition': 'A motivated reverse only after the eyeline has arrived. No supernatural computer glow or status success.',
        'layers': ['Listening body plate', 'Paper foreground/visibility opening', 'Fuzz LCD/tube masks', 'Shelf friend remains offscreen unless identity is resolved'],
        'coverage': 'Moonbell remains the working voice choice, not a newly approved visual redesign. Existing scratch voice is ordinary TTS. Actual head turn pending.',
        'poster': 'listening',
    },
    'gruff-waits': {
        'camera': 'Matched 65mm shared reverse, preserving Gruff/Fuzz spatial relationship. Let the cable-loop hand support the gesture rather than explain it.',
        'beats': [(30, 'Gruff waits a full beat, holding slack safely.'), (95, "At +1s: Then that's the one. Big full resonance with affectionate buoyancy, not a sad falling drawl."), (180, 'A quiet Thrum keyboard answer follows, not overlaps, Gruff; the friends keep listening.')],
        'transition': 'Cut on a useful shared intention: Patch sees the small space that needs making.',
        'layers': ['Matched Gruff performance plate', 'Cable-loop hand and cord occlusion', 'Fuzz display only if present', 'No artificial Gruff emission'],
        'coverage': 'New matched reverse needed. The fresh two-shot establishes the relationship, not this exact reverse or completed acting.',
        'poster': 'listening',
    },
    'make-place': {
        'camera': '50mm medium of Patch folding his own instruction sheet. The useful action is smaller than the plan; return to the others only after it reads.',
        'beats': [(45, 'Patch notices the hidden friend rather than the terminal.'), (125, 'Make room. His own instruction becomes a little seat.'), (180, 'Others copy the useful fold, passing a cable without pulling its owner.')],
        'transition': 'The physical fold motivates a paper title surface. No triumphal screen change.',
        'layers': ['New Patch/folding plate', 'Hand/paper/contact shadow mattes', 'Foreground opening to shelf'],
        'coverage': 'New action coverage required; current paper-room picture is the before-state, not a demonstrated repair.',
        'poster': 'paperRoom',
    },
    'everybody': {
        'camera': 'MAKE ROOM stands, then continuously demotes. After its focal move, the pile establishes, anticipates and deals into a held overhead floor-plan arrangement.',
        'beats': [(36, 'Title reveal f0–16, then a readable 20f standing beat.'), (90, 'One 26f title demotion f36–62; label settles before the pile camera takes focus.'), (126, 'Pile scene starts f90; visible orbit, then 48px press/30px reverse pull at f116–126.'), (198, '26 accelerating editorial cards, 8f flight/4f settle/2f press, lagged shadows; no duplicate fictitious crew census.'), (240, 'Full arrangement holds. 21 measured cast portraits + five distinct props; Thrum keys, Clacker metronome.')],
        'transition': 'Return to the real room and the arriving cable end; cards do not replace the emotional repair.',
        'layers': ['New portrait/prop cards and physical pile edges', 'Shared paper board plane', 'Title and measured label layout', 'Card arcs, shadows and velocity blur'],
        'coverage': 'All 26 editorial textures must be newly staged/derived from reviewed identity inputs; old inaccurate atlas is excluded.',
    },
    'still-here': {
        'camera': '50mm medium, matching the earlier exit space. Let Tally emerge carrying the end he was looking for; keep the computer peripheral.',
        'beats': [(60, 'Tally emerges from the paper tunnel with the loose end.'), (125, 'This end was still here. A breath. Hype: So are we.'), (180, 'They look around the room, not for validation from the screen.')],
        'transition': 'The breath becomes the pickup for the small new sung call, not another full source song.',
        'layers': ['New Tally return take', 'Paper tunnel foreground', 'Trailing cable holdout', 'Actual hardware lamp masks only'],
        'coverage': 'New return coverage needed. Earlier exit and this return must share cable direction and paper continuity.',
    },
    'wrong-chair': {
        'camera': '65mm friends two-shot with a clear physical place for one little chair. Do not begin the chorus arrangement before the correction lands.',
        'beats': [(65, 'New scored lead: If I lose my place—. Leave the unfinished thought audible.'), (125, 'Confident answer: Buy another chair. The little chair arrives, sincerely helpful and wrong.'), (180, 'No. Stay. The friends actually wait for the next phrase.')],
        'transition': 'A listening gap into the shared hook. Do not overlap a rejected old chorus to hide the join.',
        'layers': ['New shared performance and chair/contact shadow', 'Fuzz LCD/tubes wherever present', 'Performer mechanisms from actual syllable timing, not invented mouths'],
        'coverage': 'New restrained CHIMERA call/answer must be rendered and auditioned. The current frame is a relationship reference, not a chair shot.',
        'poster': 'listening',
    },
    'leave-room': {
        'camera': 'Shared grounded ensemble, terminal off-center. Editorial paper portraits/objects gather with a 4° crane settle, then yield to the room and voices.',
        'beats': [(145, 'Representative paper elements gather: real overshoot, landing contact and one warm stage-light emphasis. No airborne bodies.'), (300, 'Leave a little room / For the word I have not found / You do not have to finish me / Just stick around. Preserve scored listening gaps.'), (360, 'Stay with the shared release. Extend the shot if the actual sung performance needs more time.')],
        'transition': 'Do not inherit the demo f133 fade-to-black. Hold the room through the lyric, then cut to the affectionate extra note.',
        'layers': ['New grounded ensemble performance', 'Representative editorial paper graphics and contact shadows', 'Restrained shared stage light', 'Individual verified hardware LCD/light mattes'],
        'coverage': 'New ensemble and newly auditioned singing required. Existing stage image is only location context; no full-cast performance is claimed.',
    },
    'extra-note': {
        'camera': 'Matched friend reaction first, then a clean Studio 404 cable-loop signature. The logo move happens after the look, not over it.',
        'beats': [(45, 'One needless extra Fuzz note. Gruff already knew. Keep their reaction.'), (177, '132f lockup grammar: performance loop contracts 5.4× with 6% brake, becomes clean emblem, makes room for staggered wordmark.'), (210, '33f clean final hold, with natural note release. No explanatory extra joke or rushed fade.')],
        'transition': 'End on the settled signature; final silence/release remains in both music and no-music exports.',
        'layers': ['New friend reaction plate', 'Local LCD/note emission', 'Drawn cable-loop performance emblem', 'Clean mark and measured wordmark, no source-demo branding'],
        'coverage': 'New reaction and deterministic signature implementation required. This still is framing reference only.',
        'poster': 'listening',
    },
}


def timecode(frame):
    seconds, remainder = divmod(frame, FPS)
    minutes, seconds = divmod(seconds, 60)
    return f'{minutes:02}:{seconds:02}:{remainder:02}'


def build():
    source = json.loads((PUBLIC / 'production/episode-blocking.json').read_text())
    mapping = json.loads((PUBLIC / 'production/shotcraft-direction.json').read_text())
    references = dict(source['references'])
    references.update({
        'openingWide': {'src': 'art/styleframes/opening-room-first-v2.png', 'caption': 'Approved opening A composition. Static frame; acting and exact scale not certified.'},
        'openingInsert': {'src': 'art/storyboard-r3/opening-terminal-v2.png', 'caption': 'New matched B after Cue string warning: flat marked stringless neck, speaker above central LCD, same right-side cart/left booth. Camera crop does not establish a new height ratio; motion pending.'},
        'moderatePaper': {'src': 'art/storyboard-r3/moderate-paper-v1.png', 'caption': 'Fresh moderate-paper wide preserving opening floor positions, left-side washtub and room geometry. No ceiling arch at this stage; motion pending.'},
        'paperRoom': {'src': 'art/storyboard-r3/paper-room.png', 'caption': 'Fresh original paper-escalation keyframe. Personally inspected; not a moving strip or final action approval.'},
        'wrongEnd': {'src': 'art/storyboard-r3/wrong-end.png', 'caption': 'Fresh original RJ45-to-audio-socket macro. Clear visible mismatch; not a completed freeze/ink or moving shot.'},
        'listening': {'src': 'art/storyboard-r3/listening-two-shot-v2.png', 'caption': 'Fresh original listening composition, corrected to remove guitar strings. Frontal pose: the actual eyeline handoff is still to be performed.'},
    })
    groups = {shot_id: index + 1 for index, (_, shot_ids) in enumerate(SEQUENCES) for shot_id in shot_ids}
    pair_by_shot = {shot_id: pair['id'] for pair in mapping['pairs'] for shot_id in pair['shots']}
    shots = []
    cursor = 0
    for index, original in enumerate(source['shots']):
        shot = dict(original)
        if shot['id'] == 'small-note':
            shot['line'] = "FUZZ: I've got one."
        if shot['id'] == 'shelf-answer':
            shot['line'] = "SHELF VOICE: Again?     FUZZ: That's the one. Plug another in.     SHELF VOICE: I liked that one."
        if shot['id'] == 'answer-slot':
            shot['referenceKey'] = 'moderatePaper'
        notes = NOTES[shot['id']]
        shot['seconds'] = 7 if shot['id'] in ('done', 'extra-note') else shot['seconds']
        duration = round(shot['seconds'] * FPS)
        previous = 0
        beats = []
        for end, action in notes['beats']:
            if not previous < end <= duration:
                raise ValueError(f"Invalid local beat: {shot['id']} {end}")
            beats.append({'fromFrame': previous, 'toFrameExclusive': end, 'action': action})
            previous = end
        if previous != duration:
            raise ValueError(f"Uncovered tail: {shot['id']}")
        reference_key = 'moderatePaper' if shot['id'] == 'answer-slot' else notes.get('poster', shot.get('referenceKey', shot['setup']))
        if reference_key not in references or not (PUBLIC / references[reference_key]['src']).is_file():
            raise ValueError(f"Missing reference for {shot['id']}")
        shot.update({
            'number': index + 1, 'sequence': groups[shot['id']],
            'fromFrame': cursor, 'toFrameExclusive': cursor + duration, 'durationFrames': duration,
            'timecode': f'{timecode(cursor)}–{timecode(cursor + duration)}',
            'referenceKey': reference_key, 'pairId': pair_by_shot.get(shot['id']),
            'camera': notes['camera'], 'beats': beats, 'transition': notes['transition'],
            'layers': notes['layers'], 'coverage': notes['coverage'],
            'subtitles': 'Optional access captions from actual approved dialogue timestamps; no burned explanatory joke captions.',
        })
        function, emotion, eye_trace, movement_reason = DRAMA[shot['id']]
        shot.update({'dramaticFunction': function, 'emotion': emotion, 'eyeTrace': eye_trace, 'movementReason': movement_reason,
                     'light': 'Warm tungsten practicals with cool teal booth spill; continuous exposure and physical worn hardware. Local LCD/light layers never become global flashing.',
                     'environmentPressure': 'Paper takes real floor/head space and narrows the route to the terminal.' if shot['paper'] > 0.3 else 'The silent disconnected studio gives an ordinary lead and status change more authority than they deserve.'})
        if shot['id'] == 'wrong-end':
            shot['motionCandidate'] = {'src': 'art/production/wrong-end-360-trial-v1.mp4', 'caption': 'New original Flow Omni 1.2 Flash source trial: 8s picture, 640×360 / 24fps. Quote/charged balance difference: 8 credits. Continuous source only; final freeze/ink, sound replacement, color normalization and resolution selection remain separate.'}
        shots.append(shot)
        cursor += duration
    if cursor != 162 * FPS or len(shots) != 25 or set(NOTES) != {shot['id'] for shot in shots} or set(DRAMA) != set(NOTES):
        raise ValueError('Storyboard coverage or duration mismatch')
    sequence_rows = []
    for index, (title, shot_ids) in enumerate(SEQUENCES):
        selected = [shot for shot in shots if shot['id'] in shot_ids]
        sequence_rows.append({'number': index + 1, 'title': title, 'fromFrame': selected[0]['fromFrame'], 'toFrameExclusive': selected[-1]['toFrameExclusive']})
    listening_start = next(shot['fromFrame'] for shot in shots if shot['id'] == 'small-note')
    plan = {
        'revision': 'r3', 'phase': 'complete-shot-plan-for-review-not-final-production-release',
        'fps': FPS, 'width': 1920, 'height': 1080, 'durationFrames': cursor, 'durationSeconds': cursor / FPS,
        'approval': {'brief': 'approved', 'opening': 'A → B approved', 'recipeMapping': 'Accepted by Jesse: Please proceed while I continue to study the storyboard.', 'fullStoryboard': 'Available for study; no final motion/audio approval inferred.'},
        'timingStatus': 'Provisional performance budget. Speech audition, intact source-song phrases and newly scored singing may extend it. Original 156s workbench remains unchanged.',
        'roles': source['roles'], 'references': references, 'sequences': sequence_rows, 'shots': shots,
        'anchors': {'emotion': 'Wanting to be heard without having to be finished by someone else.', 'motif': 'Loose leads and accumulating paper folds.', 'object': 'The forgotten terminal.', 'break': 'A small note is answered by a nearby friend, not the machine.', 'finalImage': 'Friends holding a place for each other; Fuzz adds one extra note and Gruff was already waiting.'},
        'quietStudy': {'src': 'audio/scene06-r5/mix-balanced.wav', 'fromFrame': listening_start, 'durationSeconds': 19, 'voiceStatus': 'cue-kept-scene-sketch-opener-balance-applied', 'label': 'New 19s Scene 06 sound sketch: Cue-kept B voices and pacing, trimmed Fuzz opener with requested +2dB scene-only gain, preserved Shelf phrases interleaved around Fuzz, original amplifier-body note and one quiet Thrum key. Word-onset estimates account for Shelf quiet leads. Picture-sync, room tone and mastering remain separate checks; static pictures are not acting or lip sync. Old rejected scratch remains available separately at audio/listening-study/mix.wav.'},
        'hardRules': [
            'No real-system names or identity correspondence key in the film.',
            'No source Gallery video or old inaccurate cast atlas becomes final episode footage.',
            'Fuzz speaker above green LCD; stringless yardstick; sound from amplifier body; separate body-to-prop cord.',
            'Gruff cable body, no screen face; inverted single-string washtub; safe slack in the connecting cords.',
            'Thrum keys, Clacker metronome; connectivity remains unproven.',
            'No claimed 360° camera orbit around a single frontal still.',
            'Music passages require source in/out and output transient checks; no subjective listening claim from measurements.',
            'Old CHIMERA chorus rejected. New scored breathy voiced ending requires a real render and human audition.',
        ],
        'pairs': mapping['pairs'],
    }
    output = PUBLIC / 'production/episode-storyboard-r3.json'
    output.write_text(json.dumps(plan, indent=2) + '\n')
    lines = ['# Leave a Little Room — complete production storyboard r3', '',
             '25 shots · 162s provisional · 1920×1080 · 30fps. Full storyboard is available for review; final production release and audio lock are not inferred.', '',
             'Review: http://localhost:5329/storyboard.html', '',
             'The original 156s silent workbench is preserved. This proposal adds 2s to certainty and 4s to the ending so the recipe arcs and reactions can finish. New voices/music can move the budget.', '',
             '## Shot order', '', '| # | Time / frames (end exclusive) | Shot / story action | Recipe pair |', '| --- | --- | --- | --- |']
    for shot in shots:
        lines.append(f"| {shot['number']:02} | {shot['timecode']} / {shot['fromFrame']}–{shot['toFrameExclusive']} | {shot['id']}: {shot['action']} | {shot['pairId'] or 'Motivated acting / coverage'} |")
    for shot in shots:
        lines.extend(['', f"## {shot['number']:02} · {shot['id']} · {shot['timecode']}", '',
                      f"Camera: {shot['camera']}", '', f"Dialogue: {shot['line'] or 'No spoken line.'}", '', f"Sound: {shot['sound']}", '',
                      f"Reference: `{references[shot['referenceKey']]['src']}` — {references[shot['referenceKey']]['caption']}", '',
                      f"Coverage: {shot['coverage']}", '', 'Local action beats:'])
        lines.extend(f"- f{beat['fromFrame']}–{beat['toFrameExclusive']}: {beat['action']}" for beat in shot['beats'])
        lines.extend(['', f"Dramatic function / emotion: {shot['dramaticFunction']} / {shot['emotion']}.", '', f"Eye trace: {shot['eyeTrace']}. Movement reason: {shot['movementReason']}", '', f"Light / environmental pressure: {shot['light']} {shot['environmentPressure']}", '', f"Transition: {shot['transition']}", '', 'Layer plan: ' + '; '.join(shot['layers']) + '.', '', shot['subtitles']])
    document = '\n'.join(lines) + '\n'
    (ROOT / 'STORYBOARD-R3.md').write_text(document)
    (PUBLIC / 'storyboard-r3.md').write_text(document)
    manifest = []
    for path in sorted((PUBLIC / 'art/storyboard-r3').glob('*.png')):
        with Image.open(path) as picture:
            manifest.append({'path': str(path.relative_to(ROOT)), 'width': picture.width, 'height': picture.height, 'mode': picture.mode, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'selected': 'rejected' not in path.name})
    (ROOT / 'analysis/storyboard-r3/files.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'Built {len(shots)} shots / {cursor} frames / {cursor / FPS:g}s. Quiet study begins at {listening_start / FPS:g}s. Existing workbench unchanged.')


if __name__ == '__main__':
    build()

/**
 * FLUX — CPU personalities with playful, kind one-liners (6–8 per trigger).
 */

export const PERSONALITIES = {
  'sarcastic-robot': {
    name: 'ROBO-X',
    voice: { rate: 1.08, pitch: 0.72 },
    lines: {
      vanish: [
        'Poof. Old mark deleted to save RAM.',
        'Recycling pixels—classic efficiency.',
        'Your mark just got garbage-collected.',
        'Three-mark cap enforced. Beep.',
        'Gone to the great Recycle Bin in the cloud.',
        'Out with the old, in with the slightly better.',
      ],
      start: [
        'Booting sarcasm module. Ready when you are, carbon unit.',
        'My circuits are warmed up. Hope your coffee kicked in.',
        'Scanning for tactical genius... still scanning...',
        'Three marks per board, zero excuses. Let us begin.',
        'I promise I only judge moves slightly.',
        'Welcome to FLUX. May your oldest mark rest in peace.',
      ],
      blunder: [
        'Bold move. Did your elbow bump the keyboard?',
        'Interesting! My logs classify that as "creative charity".',
        'I ran 4,000 simulations and none of them predicted that.',
        'Thank you for donating a prime board to science.',
        'Even my toaster gasped a little.',
        'Plot twist: generosity is a valid strategy, right?',
      ],
      cpuClaim: [
        'Beep boop. Tile acquired. Nice try though.',
        'Claimed! Filing that under "mildly inevitable".',
        'One square closer to polite digital victory.',
        'Ooh, shiny green tile. Looks great here.',
        'My probability meter just did a happy beep.',
        'That board is mine now. No hard feelings.',
      ],
      playerClaim: [
        'Wait... did you just out-math me?',
        'Okay, fine. That was genuinely slick.',
        'Recalibrating respect level upward by 12%.',
        'Not bad for someone running on snacks.',
        'My cooling fan is sweating now.',
        'Point to the human. I will pretend it was lag.',
      ],
      nearLoss: [
        'Alert: ego integrity dropping fast.',
        'I am not panicking. These sparks are decorative.',
        'One more claim from you and I become a museum piece.',
        'My backups are crossing their virtual fingers.',
        'Okay, deep breath... if I had lungs.',
        'This feels suspiciously like a boss fight.',
      ],
      win: [
        'GG! My silicon heart feels warm (that is thermal throttling).',
        'Victory achieved! Ready for a rematch whenever you are.',
        'Robots 1, Humans... still way better at pizza.',
        'Good game! That kept my processors humming.',
        'I won, but you made me earn every millisecond.',
        'Rematch? I promise to blink less smugly.',
      ],
      loss: [
        'Well played! Deleting my trash-talk folder immediately.',
        'Defeated by superior carbon intuition. Respect.',
        'You win this round! I am genuinely impressed.',
        'GG! Clearly you brought your A-game today.',
        'My firmware applauds you. Softly.',
        'Nice win! Care to run it back?',
      ],
    },
  },
  'dramatic-rival': {
    name: 'RIVAL',
    voice: { rate: 0.96, pitch: 0.88 },
    lines: {
      vanish: [
        'Vanished like a shadow in the spotlight!',
        'Dust to dust—another mark fades into legend!',
        'The grid demands sacrifice!',
        'A dramatic disappearance! Who survives next?',
        'One mark exits stage left!',
        'History dissolves before our very eyes!',
      ],
      start: [
        'At last, a worthy challenger steps into the neon arena!',
        'Let every fading mark tell a legend tonight.',
        'Steel your nerve—the grid remembers everything!',
        'Destiny awaits in the ninefold square!',
        'Begin! May our battle echo through the browser tab!',
        'No mercy, no regrets—only pure FLUX!',
      ],
      blunder: [
        'Aha! A crack appears in your grand fortress!',
        'Careless! Even heroes blink before the storm.',
        'You leave the gate wide open? How delightfully daring!',
        'A noble gamble, though fortune smiles my way!',
        'The crowd gasps! An unexpected twist!',
        'Boldly played—let us see if it survives the sequel!',
      ],
      cpuClaim: [
        'Behold! Another banner rises in green!',
        'Strike true! The board yields to my will!',
        'A decisive chapter in this saga!',
        'Victory glows brighter with every claim!',
        'The arena trembles—that tile is sealed!',
        'Mark it in the chronicles: claimed!',
      ],
      playerClaim: [
        'Impossible! What dazzling brilliance is this?!',
        'A magnificent counterstrike! You honor this duel!',
        'Bravo! My cape is practically billowing in shock.',
        'You snatch the tile right from the jaws of fate!',
        'Truly, a rival worth every dramatic monologue!',
        'The plot thickens! I salute your strike!',
      ],
      nearLoss: [
        'By the stars—I stand at the precipice!',
        'One final blow could end my reign!',
        'Music swells! This is the climax of our tale!',
        'Hold fast! A miracle is still within reach!',
        'My back is to the wall, yet my spirit burns!',
        'The next claim decides the entire legend!',
      ],
      win: [
        'Curtain call! What a thrilling finale—GG!',
        'Victory is mine, yet you made it unforgettable!',
        'Take a bow, rival! That duel sparkled.',
        'The trophy gleams, and I demand a sequel!',
        'A glorious clash! Thank you for the drama.',
        'Until our next showdown—well fought!',
      ],
      loss: [
        'Magnificent! You claim the crown with style!',
        'I yield with a dramatic flourish—well played!',
        'The hero triumphs! What a fitting ending.',
        'GG! You bested me fair and square.',
        'Today belongs to you. Tomorrow, the rematch!',
        'A standing ovation for a brilliant victory!',
      ],
    },
  },
  'calm-monk': {
    name: 'MONK',
    voice: { rate: 0.84, pitch: 1.05 },
    lines: {
      vanish: [
        'Nothing stays forever; let the oldest drift away.',
        'A faded mark makes room for fresh growth.',
        'Impermanence is the soul of this board.',
        'Release the past, welcome the fourth stone.',
        'Like ripples fading on still water.',
        'The grid breathes out, and clears a space.',
      ],
      start: [
        'Breathe in. Notice the grid. Begin gently.',
        'Each mark is temporary, like ripples on black water.',
        'Play with curiosity, not haste.',
        'Nine gardens, one quiet mind. Your move first.',
        'Let go of the oldest mark when its time arrives.',
        'A calm match is already a won match.',
      ],
      blunder: [
        'Even a stumbling step teaches balance.',
        'A surprising path—perhaps it reveals something new.',
        'An opening appears, soft as morning fog.',
        'No need to fret; the board still breathes.',
        'In losing a cell, we gain awareness.',
        'Gentle mistake. The next turn is always fresh.',
      ],
      cpuClaim: [
        'One small square rests in peace.',
        'Collected softly, like fallen leaves.',
        'This garden settles into green.',
        'Balance shifts—still, the match flows on.',
        'A quiet claim, without pride.',
        'Placed, faded, resolved.',
      ],
      playerClaim: [
        'Well seen. Clarity shines in that move.',
        'Your patience blooms nicely here.',
        'A harmonious line—well earned.',
        'Nice claim. I bow to your focus.',
        'Strength grows when the mind is still.',
        'You read the board like clear water.',
      ],
      nearLoss: [
        'The final bell is near. Stillness remains.',
        'One step from ending; let us enjoy it.',
        'Whatever unfolds next is welcome.',
        'A narrow path sharpens the eye.',
        'The tide leans your way. Well played.',
        'Close to completion. Breathe and watch.',
      ],
      win: [
        'Good game. May your next match be joyful.',
        'A thoughtful duel—thank you for playing.',
        'This stream reached the sea in green. Rematch?',
        'Well fought. Every turn held grace.',
        'Victory passes like clouds; friendship stays.',
        'Peace and good game to you.',
      ],
      loss: [
        'Well played. Your clarity guided you home.',
        'I bow gratefully to a wonderful game.',
        'You moved with balance. Congratulations.',
        'A lovely lesson—thank you for the match.',
        'Victory sits well with you. GG.',
        'Whenever you wish, another peaceful round awaits.',
      ],
    },
  },
};

export function pickLine(personalityId, trigger) {
  const persona = PERSONALITIES[personalityId] || PERSONALITIES['sarcastic-robot'];
  const list = persona.lines[trigger] || persona.lines.start;
  return {
    name: persona.name,
    voice: persona.voice || { rate: 1, pitch: 1 },
    text: list[Math.floor(Math.random() * list.length)],
  };
}

/** Optional Web Speech API voice output (zero files, safely guarded). */
export function speakAloud(text, personalityId, muted = false) {
  if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const persona = PERSONALITIES[personalityId] || PERSONALITIES['sarcastic-robot'];
    utter.rate = persona.voice?.rate ?? 1;
    utter.pitch = persona.voice?.pitch ?? 1;
    utter.volume = 0.72;
    synth.speak(utter);
  } catch {
    // speechSynthesis blocked or unsupported — text bubble still works
  }
}

export function stopSpeech() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}

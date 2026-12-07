/**
 * Shared, offline reward overlay. Call enrichCatalog after loading or merging
 * upstream metadata on either platform. No I/O, platform APIs, or dependencies.
 * Unknown figures/games remain unchanged. Full figure IDs prevent variant leaks.
 * rewardUpdated is the research date, not a promise that upstream was verified.
 */
const UPDATED = '2026-10-21';
const MARKER = 'powertag-curated-rewards';
const source = (title, url) => ({ title, url });
const sources = {
  totk: source('Nintendo: Tears of the Kingdom amiibo use and daily limit', 'https://en-americas-support.nintendo.com/app/answers/detail/a_id/61937/p/988/c/950'),
  fabrics: source('Nintendo Life: Tears of the Kingdom fabric rewards by figure', 'https://www.nintendolife.com/guides/zelda-tears-of-the-kingdom-all-paraglider-fabrics-full-list-locations-how-to-change'),
  drops: source('Zelda Wiki: Tears of the Kingdom drop tables and progression conditions', 'https://zeldawiki.wiki/wiki/Amiibo_in_Tears_of_the_Kingdom'),
  mineru: source("Nintendo: Mineru's Construct, Tears of the Kingdom series", 'https://www.nintendo.com/us/store/products/amiibo-minerus-construct-120820/'),
  mineruDrops: source("Zelda Wiki: Mineru's Construct rewards", 'https://zeldawiki.wiki/wiki/Mineru%27s_Construct'),
  botw: source('Nintendo Life: Breath of the Wild rewards by figure', 'https://www.nintendolife.com/guides/zelda-breath-of-the-wild-all-amiibo-unlocks'),
  botwEquipment: source('Pocket Tactics: Breath of the Wild figure-specific equipment', 'https://www.pockettactics.com/botw/breath-of-the-wild-amiibo'),
  wolf: source('Nintendo: Breath of the Wild Wolf Link companion and hearts', 'https://www.youtube.com/watch?v=1CfFnLoiLqk'),
  echoes: source('Nintendo: Echoes of Wisdom amiibo use and limits', 'https://en-americas-support.nintendo.com/app/answers/detail/a_id/66458/p/989/c/950'),
  outfits: source('Nintendo Life: Echoes of Wisdom outfit requirements', 'https://www.nintendolife.com/guides/zelda-echoes-of-wisdom-all-amiibo-unlocks-and-rewards'),
  sky: source('Nintendo: Zelda and Loftwing travel functionality', 'https://www.nintendo.com/us/store/products/zelda-loftwing-the-legend-of-zelda-skyward-sword-hd-amiibo/'),
  awakening: source("Nintendo: Link's Awakening Chamber Dungeon amiibo features", 'https://zelda.nintendo.com/links-awakening/ca/gameplay/'),
  twilight: source('Nintendo: Twilight Princess HD amiibo effects', 'https://www.nintendo.com/en-gb/Games/Wii-U/The-Legend-of-Zelda-Twilight-Princess-HD-1082222.html'),
  calamity: source('Nintendo Life: Age of Calamity rewards and daily limit', 'https://www.nintendolife.com/guides/hyrule-warriors-age-of-calamity-amiibo-what-do-amiibo-unlock'),
  imprisonment: source('Nintendo: Age of Imprisonment amiibo and separate save-data bonuses', 'https://www.nintendo.com/en-ca/store/products/hyrule-warriors-age-of-imprisonment-121583/'),
  dread: source('Nintendo: Metroid Dread Samus and E.M.M.I. bonuses', 'https://www.nintendo.com/au/games/nintendo-switch/metroid-dread/'),
  mario: source('Nintendo: Mario wedding outfit amiibo', 'https://www.nintendo.com/us/store/products/amiibo-mario-wedding-outfit-super-mario-odyssey-105884/'),
  odyssey: source('Nintendo: Super Mario Odyssey wedding amiibo effects', 'https://www.nintendo.com/en-gb/News/2017/September/Catch-up-on-all-the-Super-Mario-Odyssey-news-from-the-Nintendo-Direct--1281383.html'),
  xenoblade: source('Nintendo: Xenoblade Chronicles 3 version 2.2.0 and alternate unlocks', 'https://www.nintendo.com/en-gb/Support/Nintendo-Switch/Game-Updates/How-to-Update-Xenoblade-Chronicles-3-2247552.html'),
};
const Z = 'The Legend of Zelda: ';
const TOTK = Z + 'Tears of the Kingdom';
const MINERU = '010d000004a70902';
const platforms = ['games3DS', 'gamesSwitch', 'gamesSwitch2', 'gamesWiiU'];
const normalize = name => String(name || '').replace(/[\u2013\u2014]/g, '-').replace(/\u00a0/g, ' ').trim();

// Figure-to-fabric mapping; these are possible chest drops, not guaranteed scans.
const fabrics = {
  '0101030004140902': 'Goddess',
  '0140000003550902': 'Ancient-Sheikah',
  '0100000000040002': 'Mirror of Twilight',
  '0100000003530902': 'Tunic of Memories',
  '01000000034f0902': 'Pixel',
  '0100000003540902': 'Hylian-Hood',
  '0100010003500902': 'King of Red Lions',
  '0101000003560902': 'Hyrule-Princess',
  '01000000037c0002': 'Lon Lon Ranch',
  '01030000024f0902': 'Mirror of Twilight',
  '0105000003580902': 'Goron-Champion',
  '010b000004a50902': 'Sage of Wind',
  '010c000004a60902': 'Sage of Fire',
  '010a000004a40902': 'Sage of Water',
  '0109000004a30902': 'Sage of Lightning',
  '01070000035a0902': 'Zora-Champion',
  '01080000035b0902': 'Rito-Champion',
  '0101000003520902': 'Bygone-Royal',
  '01000000034d0902': 'Mirror of Twilight',
  '01020100041a0902': 'Gerudo-King',
  '01000000034b0902': 'Lon Lon Ranch',
  '01000000034c0902': "Majora's Mask",
  '01410000035c0902': 'Bokoblin',
  '0106000003590902': 'Gerudo-Champion',
  '0100000003990902': 'Egg',
  '0101000004190902': 'Princess Zelda',
  '0100000004180902': "Champion's Leathers",
  '0100010000160002': 'King of Red Lions',
  '01000000034e0902': 'Sword-Spirit',
  '0101010000170002': 'Sheik',
  '01020100001b0002': 'Demon King',
  '01010000000e0002': 'Princess of Twilight',
  [MINERU]: 'Sage of Spirit',
};
const totkExtras = {
  '0100000000040002': 'Can summon Epona. Use a suitable outdoor location where a horse can appear.',
  '01000000034d0902': 'Can summon Epona. Use a suitable outdoor location where a horse can appear.',
  '01030000024f0902': 'Provides meat drops; does not summon a Wolf Link companion in this game.',
  '0105000003580902': 'Possible equipment includes the Vah Rudania Divine Helm.',
  '01070000035a0902': 'Possible equipment includes the Vah Ruta Divine Helm.',
  '01080000035b0902': 'Possible equipment includes the Vah Medoh Divine Helm.',
  '0106000003590902': 'Possible equipment includes the Vah Naboris Divine Helm.',
  '010b000004a50902': 'Drops fruit and arrows; possible bows include Swallow Bow and Falcon Bow as story progress allows.',
  '010c000004a60902': 'Drops minerals; possible equipment includes Cobble Crusher as story progress allows.',
  '010a000004a40902': 'Drops fish; possible equipment includes Zora Spear as story progress allows.',
  '0109000004a30902': 'Drops meat; possible equipment includes Gerudo Scimitar and Gerudo Shield as story progress allows.',
};
const botw = {
  '0100000000040002': 'Can summon Epona; chest rewards can include pieces of the Twilight armor set.',
  '01000000034d0902': 'Can summon Epona; chest rewards can include pieces of the Twilight armor set.',
  '01010000000e0002': 'Possible special reward: Twilight Bow. Also provides herbs and ordinary bow or gem rewards.',
  '0101010000170002': "Possible special reward: Sheik's Mask. Also provides mushrooms and equipment.",
  '0100010000160002': 'Possible special rewards: Wind armor pieces and Sea-Breeze Boomerang; also fish.',
  '0100010003500902': 'Possible special rewards: Wind armor pieces and Sea-Breeze Boomerang; also fish.',
  '01020100001b0002': 'Possible special reward: Sword of the Six Sages. Barrels may be explosive.',
  '01000000037c0002': 'Provides fish and equipment or arrows; no exclusive costume is documented for this figure in this game.',
  '01000000034f0902': 'Possible special rewards: Hero armor pieces and Sword.',
  '01000000034b0902': "Possible special rewards: Time armor pieces and Biggoron's Sword.",
  '0101000003520902': "Possible special reward: Hero's Shield; also plants, shields or gems.",
  '0100000003540902': "Possible horse gear: Traveler's Bridle and Traveler's Saddle. Also mushrooms and equipment; this is not the Epona figure.",
  '0100000003530902': 'Provides bows or arrows, with meat and fish.',
  '0140000003550902': 'Possible rewards include Guardian equipment and ancient materials; also breakable metal boxes.',
  '01000000034c0902': 'Possible special rewards: Fierce Deity Mask, Armor, Boots and Sword.',
  '01000000034e0902': 'Possible special rewards: Cap, Tunic and Trousers of the Sky, and Goddess Sword.',
  '0105000003580902': 'Possible special reward: Vah Rudania Divine Helm.',
  '01070000035a0902': 'Possible special reward: Vah Ruta Divine Helm.',
  '01080000035b0902': 'Possible special reward: Vah Medoh Divine Helm.',
  '0106000003590902': 'Possible special reward: Vah Naboris Divine Helm.',
};
const blue = new Set(['01010000000e0002', '0101010000170002', '0101000003520902', '0101030004140902', '0101000003560902', '0101000004190902']);
const red = new Set(['0100000000040002', '0100000003530902', '01000000034f0902', '0100000003540902', '0100010003500902', '01000000037c0002', '01000000034d0902', '01000000034b0902', '01000000034c0902', '0100000003990902', '0100000004180902', '0100010000160002', '01000000034e0902']);
const black = new Set(['01020100001b0002', '01020100041a0902', '0105000003580902', '01080000035b0902', '01070000035a0902', '0106000003590902', '01410000035c0902', '0140000003550902']);

// Only these vague upstream placeholders are superseded. Specific upstream
// rewards, unknown future additions, usage metadata and write flags survive.
const placeholders = new Set([
  'Receive materials and a weapon or rare item',
  'Unlock an amiibo-exclusive character-specific paraglider fabric',
  'Receive materials and a rare or exclusive item',
  'Unlock an amiibo-exclusive outfit / Receive smoothie ingredients',
]);
const detail = (text, refs, replace = []) => ({ text, refs, replace });

function rewardFor(id, platform, gameName) {
  const name = normalize(gameName);
  if ((platform === 'gamesSwitch' && name === TOTK) ||
      (platform === 'gamesSwitch2' && name === TOTK + ' - Nintendo Switch 2 Edition')) {
    if (!fabrics[id]) return null;
    if (id === MINERU) return detail(
      "Mineru's Construct (Tears of the Kingdom series): possible Sage of Spirit Fabric for the paraglider. Also spawns iron boxes, with a chance of Zonaite. Chest possibilities include Construct Bow, Strong Construct Bow after completing the Great Sky Island, and Zonaite Bow after visiting the Depths. The drop table was added in version 1.4.0; use updated software. Each figure can be used once per day per Nintendo Account. The fabric and specific bow are not guaranteed on each scan. Exact drop details are documented by Zelda Wiki; Nintendo identifies the figure's associated game.",
      [sources.mineru, sources.totk, sources.mineruDrops, sources.drops]);
    return detail(`Possible paraglider reward: ${fabrics[id]} Fabric. Each figure can be used once per day per Nintendo Account; a fabric is not guaranteed on each scan. ${totkExtras[id] || 'Also provides materials and possible equipment rewards.'}`,
      [sources.totk, sources.fabrics, sources.drops]);
  }
  if (name === Z + 'Breath of the Wild' && ['gamesSwitch', 'gamesWiiU'].includes(platform)) {
    if (id === '01030000024f0902') return detail('Summons Wolf Link to fight enemies and help hunt. He starts with three hearts unless compatible Twilight Princess HD save data supplies additional hearts, and disappears when his hearts are depleted.', [sources.wolf], ['Bring Wolf Link into the game as a partner character']);
    if (botw[id]) return detail(botw[id] + ' Each figure can be used once per day. Random chest drops vary; rare equipment is not guaranteed and availability can depend on game progress.', [sources.botw, sources.botwEquipment]);
  }
  if (platform === 'gamesSwitch' && name === Z + 'Echoes of Wisdom') {
    const outfit = blue.has(id) ? 'Blue Attire' : red.has(id) ? 'Red Tunic' : black.has(id) ? 'Black Cat Clothing' : null;
    if (outfit) return detail(`Unlocks ${outfit} after completing Hyrule Castle Dungeon and gaining access to outfit changes. Other rewards include smoothie ingredients. Each figure can be scanned once per day per Nintendo Account, with up to three figures per day.`, [sources.echoes, sources.outfits]);
  }
  if (platform === 'gamesSwitch' && name === Z + 'Skyward Sword HD' && id === '0101030004140902') return detail('Travel from the surface to the sky, including from inside dungeons. Scan Zelda and Loftwing again in the sky to return to the surface location you left.', [sources.sky]);
  if (platform === 'gamesSwitch' && name === Z + "Link's Awakening" && id === '0100000003990902') return detail('Unlocks Shadow Link as an enemy for the Chamber Dungeon. Compatible Zelda amiibo can also store a created Chamber Dungeon for sharing with another player.', [sources.awakening]);
  if (platform === 'gamesWiiU' && name === Z + 'Twilight Princess HD') {
    if (['0100000000040002', '0100010000160002'].includes(id)) return detail('Refills your arrow supply.', [sources.twilight]);
    if (['01010000000e0002', '0101010000170002'].includes(id)) return detail('Refills the heart gauge.', [sources.twilight]);
    if (id === '01020100001b0002') return detail('Enemy attacks deal twice as much damage until the play session ends. This increases the challenge; it is not a weapon or armor reward.', [sources.twilight]);
  }
  if (platform === 'gamesSwitch' && name === 'Hyrule Warriors: Age of Calamity') return detail('Provides randomized weapons or materials. Up to five amiibo can be used per day. A particular weapon is not guaranteed.', [sources.calamity]);
  if (platform === 'gamesSwitch2' && name === 'Hyrule Warriors: Age of Imprisonment') return detail('Compatible amiibo provide items such as crafting materials. Nintendo does not specify an exact reward table for this figure in the cited page. High Guard\'s Sword and High Guard\'s Claymore are separate save-data bonuses, not documented amiibo rewards.', [sources.imprisonment], ['Receive specific crafting materials or a weapon for the character']);
  if (platform === 'gamesSwitch' && name === 'Metroid Dread') {
    if (id === '05c0000004121302') return detail('The Metroid Dread Samus figure unlocks a permanent bonus Energy Tank. It can also recover Energy once per day; repeat scans do not grant another permanent tank.', [sources.dread]);
    if (id === '05c4000004131302') return detail('The E.M.M.I. figure unlocks a permanent bonus Missile+ Tank. It can also recharge Missile ammo once per day; repeat scans do not grant another permanent tank.', [sources.dread]);
  }
  if (platform === 'gamesSwitch' && name === 'Super Mario Odyssey') {
    if (id === '0000000003710102') return detail("Unlocks Mario's Tuxedo wedding costume and provides temporary invincibility.", [sources.mario]);
    if (id === '0002000003720102') return detail('The Peach wedding figure provides a Life-Up Heart.', [sources.odyssey]);
    if (id === '0005000003730102') return detail('The Bowser wedding figure reveals regional coin locations.', [sources.odyssey]);
  }
  if (platform === 'gamesSwitch' && name === 'Xenoblade Chronicles 3') {
    const who = id === '22430000043d1b02' ? ['Noah', 'N', 'Noah, Lanz and Eunie'] : id === '22440000043e1b02' ? ['Mio', 'M', 'Mio, Sena and Taion'] : null;
    if (who) return detail(`Requires version 2.2.0 or later. Unlocks Consul ${who[1]}'s Armor for ${who[0]} and jacket-free outfits for ${who[2]}. These rewards can also be earned without amiibo by meeting conditions and speaking to Miibomii at Llyn Nyddwr Camp in Fornis. Outfit names vary by region.`, [sources.xenoblade]);
  }
  return null;
}

function enrichGame(game, rule) {
  const usage = (game.amiiboUsage || []).filter(u => u.rewardCurated !== MARKER &&
    (u.write !== false || (!placeholders.has(u.Usage) && !rule.replace.includes(u.Usage))));
  const refs = new Map((game.rewardSources || []).map(s => [s.url, s]));
  for (const ref of rule.refs) refs.set(ref.url, { ...ref });
  return {
    ...game,
    amiiboUsage: [...usage, { Usage: rule.text, write: false, rewardCurated: MARKER }],
    rewardSources: [...refs.values()],
    rewardUpdated: UPDATED,
  };
}

/**
 * @param {Array<object>} catalog AmiiboAPI-shaped catalog (not modified).
 * @returns {Array<object>} Catalog with curated Usage text and per-game sources.
 * Reapply AFTER every refresh merge. Existing IDs and unrelated data survive.
 */
export function enrichCatalog(catalog) {
  if (!Array.isArray(catalog)) throw new TypeError('Expected a catalog array');
  const figures = catalog.filter(figure => !figure?.announcementOnly);
  const upcoming = ['Link', 'Zelda'].flatMap(character => {
    const name = 'Young ' + character;
    const slug = character.toLowerCase();
    const head = character === 'Link' ? '01000000' : '01010000';
    const tail = character === 'Link' ? '04fd0902' : '04ff0902';
    if (figures.some(figure => figure.head + figure.tail === head + tail || (/ocarina of time/i.test(figure?.amiiboSeries) && figure.name === name))) return [];
    return [{ head, tail, name, character: name,
      amiiboSeries: 'The Legend of Zelda: Ocarina of Time (coming 2027)',
      gameSeries: 'The Legend of Zelda', type: 'Figure', announcementOnly: true,
      image: '/images/announced-oot-' + slug + '.png' }];
  });
  return [...figures, ...upcoming].map(figure => {
    if (!figure || typeof figure !== 'object') return figure;
    const id = `${figure.head || ''}${figure.tail || ''}`.toLowerCase();
    const result = { ...figure };
    for (const platform of platforms) {
      if (!Array.isArray(figure[platform])) continue;
      // Some upstream games have separate records for different effects.
      // Enrich only the first; preserve the other records and their metadata.
      const seen = new Set();
      result[platform] = figure[platform].map(game => {
        if (!game || typeof game !== 'object') return game;
        const name = normalize(game.gameName);
        if (seen.has(name)) return game;
        seen.add(name);
        const rule = rewardFor(id, platform, name);
        return rule ? enrichGame(game, rule) : game;
      });
    }
    if (/^(the )?legend of zelda$/i.test(figure.gameSeries) && figure.type === 'Figure') {
      const title = Z + 'Ocarina of Time';
      const entries = [...(result.gamesSwitch2 || [])];
      const index = entries.findIndex(game => normalize(game.gameName) === title);
      const game = entries[index] || { gameName: title, gameID: [], amiiboUsage: [] };
      const mask = /ocarina of time/i.test(figure.amiiboSeries) && /^young (link|zelda)$/i.test(figure.name);
      const effect = mask ? 'Unlocks a nostalgic mask.' : 'Summons useful items for your adventure.';
      const rule = detail(effect + ' Scanning becomes available when you first reach Hyrule Field. You can use up to five figures per day. ZELDA NOTES grants a bonus use after tracking five scans of the same compatible figure.', [
        source('Nintendo: Ocarina of Time amiibo rewards', 'https://en-americas-support.nintendo.com/app/answers/detail/a_id/71861'),
      ]);
      const updated = { ...enrichGame(game, rule), rewardUpdated: '2026-11-18' };
      if (index < 0) entries.push(updated);
      else entries[index] = updated;
      result.gamesSwitch2 = entries;
    }
    if (id === MINERU) {
      for (const [platform, gameName, gameID] of [
        ['gamesSwitch', TOTK, ['0100F2C0115B6000']],
        // The edition is verified; do not invent an unknown Switch 2 title ID.
        ['gamesSwitch2', TOTK + ' - Nintendo Switch 2 Edition', []],
      ]) {
        if (!(result[platform] || []).some(g => normalize(g?.gameName) === gameName)) {
          const game = { gameName, gameID, amiiboUsage: [] };
          result[platform] = [...(result[platform] || []), enrichGame(game, rewardFor(id, platform, gameName))];
        }
      }
    }
    return result;
  });
}

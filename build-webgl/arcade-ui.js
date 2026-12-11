
import { ITEMS } from './items.js';
import { ARENAS } from './arenas.js';
import { FINISHES, SKINS, TOOLS } from './settings.js';

function slots(inventory) {
  return ITEMS.map((item, i) => `
    <button type="button" data-slot="${i + 1}" aria-pressed="false" style="--bb-item:${item.rarityColor}"
            aria-label="Slot ${i + 1}, ${item.name}">
      <kbd data-bind-label="slot${i + 1}">${i + 1}</kbd><img data-item-art="${i}" alt="">
      <span><strong data-item-name="${i}">${item.name}</strong>${inventory ? `<small>${item.rarity} · ${item.detail}</small>` : ''}</span>
    </button>`).join('');
}

export const playlist = `
  <div class="bb-playlist" aria-label="Arena modes">
    <div role="group" aria-label="Choose a mode">
      <button type="button" data-arena-mode="free" aria-pressed="true">Free Build</button>
      <button type="button" data-arena-mode="cpu" aria-pressed="false">CPU Practice</button>
      <button type="button" data-arena-mode="edit-course" aria-pressed="false">Edit Course</button>
      <button type="button" data-arena-mode="build-course" aria-pressed="false">Build Challenge</button>
      <button type="button" data-arena-mode="online" aria-pressed="false">Online 1v1</button>
    </div>
    <div class="bb-cpu-options" data-cpu-options hidden><label>Difficulty
      <select data-difficulty>
        <option value="easy">Easy</option>
        <option value="normal" selected>Normal</option>
        <option value="hard">Hard</option>
      </select>
    </label><label>CPU drill
      <select data-cpu-drill>
        <option value="duel">Standard duel</option>
        <option value="tracking">Moving target</option>
        <option value="pressure">Close-range pressure</option>
      </select>
    </label></div>
  </div>`;

export const arcadeHud = `
  <div class="bb-compass" data-compass aria-label="Compass"><span data-bearing></span><div data-compass-ticks></div></div>
  <output class="bb-fps" data-fps hidden></output>
  <div class="bb-player-status" aria-label="Player status">
    <span data-status-move>Ready</span><div class="bb-meter" title="Movement speed"><i data-speed-meter></i></div>
    <span data-status-shield>Tag shield</span><div class="bb-meter bb-shield-meter" title="Brief protection after a tag"><i data-shield-meter></i></div>
    <span data-status-item>Item ready</span><div class="bb-meter bb-item-meter" title="Item recharge"><i data-ready-meter></i></div>
  </div>
  <div class="bb-match-line" data-match-line hidden>
    <span>You <b data-player-score>0</b></span><time data-timer>1:30</time><span><b data-cpu-score>0</b> <span data-opponent>CPU</span></span>
  </div>
  <div class="bb-loadout" data-hotbar role="group" aria-label="Equipment hotbar">${slots(false)}</div>
  <div class="bb-overlay bb-inventory" data-inventory hidden role="dialog" aria-modal="true" aria-labelledby="bb-inventory-title">
    <div class="bb-modal-card">
      <div class="bb-modal-head">
        <h3 id="bb-inventory-title">Inventory</h3>
        <button type="button" data-inventory-close>Close</button>
      </div>
      <p data-inventory-materials></p>
      <div class="bb-inventory-slots">${slots(true)}</div>
    </div>
  </div>
  <output class="bb-course" data-practice-course hidden></output>
  <div class="bb-countdown" data-countdown hidden aria-live="polite"></div>
  <div class="bb-overlay" data-result hidden>
    <div class="bb-modal-card">
      <h3 data-result-title></h3>
      <p data-result-score></p>
      <button type="button" data-rematch>Rematch</button>
    </div>
  </div>
  <div class="bb-overlay bb-online" data-online-preview hidden>
    <section class="bb-modal-card" aria-label="Private room">
      <h3>Online 1v1</h3>
      <p>Invite a friend, then both select Ready. Casual matches use your Pocket Arcade profile.</p>
      <form class="bb-room-actions" data-room-form>
        <button type="button" data-room-create>Create room</button>
        <input type="text" data-room-code aria-label="Room code" maxlength="20" autocomplete="off" spellcheck="false" placeholder="Room code">
        <button type="submit">Join or reconnect</button>
        <details data-room-keypad><summary>Controller code entry</summary>
          <div class="bb-code-pad">${'0123456789abcdef'.split('').map(digit=>`<button type="button" data-code-digit="${digit}">${digit}</button>`).join('')}
          <button type="button" data-code-delete>Delete</button></div>
        </details>
      </form>
      <div data-room-session hidden>
        <div class="bb-room-actions">
          <input data-room-invite aria-label="Invite code" readonly>
          <button type="button" data-room-copy>Copy code</button>
        </div>
        <ul><li data-room-player></li><li data-room-player></li></ul>
        <div class="bb-room-actions">
          <button type="button" data-room-ready>Ready</button>
          <button type="button" data-room-leave>Leave match</button>
        </div>
      </div>
      <p class="bb-room-info"><span data-room-status role="status"></span> <span data-room-latency></span></p>
      <button type="button" data-return-free>Free Build</button>
    </section>
  </div>
  <div class="bb-connection" data-net-bar hidden>
    <span data-net-brief></span>
    <button type="button" data-room-open>Room</button>
  </div>`;


export const lobbyMarkup = `
  <div class="bb-lobby" data-lobby>
    <section aria-label="Alpine Arena lobby">
      <p class="bb-lobby-brand">Pocket Arcade / Build Battle 3D</p>
      <h2 data-lobby-title>Alpine Arena</h2>
      <label class="bb-arena-select">Arena <select data-arena-choice>${Object.entries(ARENAS).map(([id, arena]) => `<option value="${id}">${arena.name}</option>`).join('')}</select></label>
      <p data-arena-detail></p>
      <button type="button" data-arena-mode="free">Free Build <span>Solo · Unlimited materials</span></button>
      <button type="button" data-arena-mode="cpu">CPU Practice <span>Timed paint-tag matches</span></button>
      <button type="button" data-arena-mode="edit-course">Edit Course <span>Open three walls for time</span></button>
      <button type="button" data-arena-mode="build-course">Build Challenge <span>Wall, ramp and elevated floor</span></button>
      <button type="button" data-arena-mode="online">Online 1v1 <span>Private rooms</span></button>
      <div class="bb-lobby-options">
        <button type="button" data-open-locker>Locker</button>
        <button type="button" data-open-settings>Settings</button>
      </div>
    </section>
  </div>
  <div class="bb-overlay bb-locker" data-locker hidden>
    <section class="bb-modal-card" role="dialog" aria-modal="true" aria-label="Cosmetic locker">
      <div class="bb-modal-head"><h3>Cosmetic locker</h3><button type="button" data-locker-close>Back</button></div>
      ${[['skin','Explorer',SKINS],['tool','Harvesting tool',TOOLS],['finish','Building finish',FINISHES]].map(([key,title,entries]) => `
        <fieldset><legend>${title}</legend><div class="bb-locker-options">${entries.map(([label,color],i) => `
          <button type="button" data-cosmetic="${key}" data-cosmetic-index="${i}" style="--swatch:${color}" aria-pressed="false">
            ${key === 'tool' ? `<img data-tool-art="${i}" alt="">` : '<i aria-hidden="true"></i>'}${label}
          </button>`).join('')}</div></fieldset>`).join('')}
      <p>Cosmetics are saved on this browser and have no effect on gameplay or your arcade wallet.</p>
    </section>
  </div>
  <div class="bb-loading" data-loading role="status" hidden>Loading Alpine Arena…</div>`;

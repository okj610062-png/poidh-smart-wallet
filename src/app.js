/** poidh smart \u2014 UI logic. Native ES modules, no dependencies. */

import { encodeFunction, decodeUint256, decodeTuple } from './abi.js';

const CHAINS = {
  8453: { name: 'Base', v3: '0x5555Fa783936C260f77385b4E153B9725feF1719', offset: 986 },
  42161: { name: 'Arbitrum', v3: '0x5555Fa783936C260f77385b4E153B9725feF1719', offset: 180 },
  1: { name: 'Mainnet', v3: '0xE731dFadBFf20542E10D09D26Fc71445C70d4232', offset: 0 },
};

const EXAMPLE_DRAFT = 'https://poidh.xyz/d/bafkreibk5inddzrd6obxrrc4jlih3icpdsoperai7w3a2upak72fhjkgkm';

const KNOWN_ERRORS = {
  '0x4b087ad8': 'ContractsCannotCreateBounties \u2014 PoidhV3 requires msg.sender == tx.origin. Use an EOA or an EIP-7702 delegated account.',
  '0x861fbe13': 'BountyClaimed \u2014 this bounty has already been accepted.',
  '0x7a6d0c67': 'MinimumBountyNotMet \u2014 the amount is below PoidhV3\u2019s minimum.',
  '0x1a257e4d': 'IssuerCannotClaim \u2014 the bounty issuer cannot claim their own bounty.',
  '0x7f6c8e4d': 'NothingToWithdraw \u2014 there is no pending withdrawal for this address.',
};

const state = {
  provider: null,
  account: null,
  chainId: null,
  walletKind: null,
  draft: null,
  bounty: null,
  claims: [],
};

const $ = (id) => document.getElementById(id);

function setText(id, text) {
  const el = $(id);
  if (el) el.textContent = text;
}

function setHTML(id, html) {
  const el = $(id);
  if (el) el.innerHTML = html;
}

function setHidden(id, hidden) {
  const el = $(id);
  if (el) el.hidden = hidden;
}

function shorten(address) {
  if (typeof address !== 'string' || address.length < 12) return address || '';
  return address.slice(0, 6) + '\u2026' + address.slice(-4);
}

function formatEth(wei) {
  try {
    const value = BigInt(wei);
    const eth = Number(value) / 1e18;
    if (!Number.isFinite(eth)) return value.toString() + ' wei';
    return eth.toLocaleString('en-US', { maximumSignificantDigits: 6 }) + ' ETH';
  } catch {
    return String(wei);
  }
}

function parseEthToWei(input) {
  const text = String(input).trim();
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error('Invalid ETH amount');
  const [whole, frac = ''] = text.split('.');
  const paddedFrac = (frac + '0'.repeat(18)).slice(0, 18);
  return BigInt(whole || '0') * 10n ** 18n + BigInt(paddedFrac || '0');
}

function setStatus(id, message) { setText(id, message || ''); }

function chainInfo(chainId) { return CHAINS[Number(chainId)] || null; }

function frontendId(chainId, onchainId) {
  const info = chainInfo(chainId);
  return Number(onchainId) + (info ? info.offset : 0);
}

function bountyUrl(chainId, onchainId) {
  const info = chainInfo(chainId);
  return 'https://poidh.xyz/' + (info ? info.name.toLowerCase().replace('mainnet', 'ethereum') : 'base') + '/bounty/' + frontendId(chainId, onchainId);
}

async function ensureProvider() {
  if (state.provider) return state.provider;
  if (!window.ethereum) throw new Error('No injected wallet detected. Install MetaMask or another EIP-1193 wallet.');
  state.provider = window.ethereum;
  return state.provider;
}

async function ethCall(to, data) {
  const provider = await ensureProvider();
  return provider.request({ method: 'eth_call', params: [{ to, data }, 'latest'] });
}

async function sendCall(to, data, value) {
  const provider = await ensureProvider();
  const tx = { from: state.account, to, data };
  if (value && value !== '0x0') tx.value = value;
  const call = { to, data };
  if (tx.value) call.value = tx.value;
  if (state.supports5792 !== false) {
    try {
      return await provider.request({ method: 'wallet_sendCalls', params: [{ version: '1.0', chainId: '0x' + Number(state.chainId).toString(16), from: state.account, calls: [call] }] });
    } catch (err) {
      const code = err && (err.code ?? err.cause?.code);
      const unsupported = code === 4200 || code === -32601 || /not support|does not exist|unrecognized/i.test(err?.message || '');
      if (!unsupported) throw err;
      state.supports5792 = false;
    }
  }
  return provider.request({ method: 'eth_sendTransaction', params: [tx] });
}

async function detectWalletKind(address) {
  const provider = await ensureProvider();
  const code = await provider.request({ method: 'eth_getCode', params: [address, 'latest'] });
  if (!code || code === '0x' || code === '') return { kind: 'eoa', label: 'EOA \u2713 can create bounties', canCreate: true, advice: '' };
  if (code.startsWith('0xef0100')) return { kind: '7702', label: 'EIP-7702 delegated account \u2713 can create bounties', canCreate: true, advice: 'Executes as the EOA \u2014 invisible to PoidhV3.' };
  return { kind: 'contract', label: 'Contract wallet \u2014 cannot create directly', canCreate: false, advice: 'PoidhV3 enforces msg.sender == tx.origin. Safe / ERC-4337 users can still manage bounties (accept, vote, withdraw are not origin-gated in the same way).' };
}

async function switchTo(chainId) {
  const provider = await ensureProvider();
  const hexId = '0x' + Number(chainId).toString(16);
  const info = chainInfo(chainId);
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hexId }] });
  } catch (err) {
    if (err && (err.code === 4902 || /unrecognized|recognized/i.test(err.message || ''))) {
      const params = {
        chainId: hexId,
        chainName: info ? info.name : 'Unknown',
        nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
      };
      if (Number(chainId) === 8453) params.rpcUrls = ['https://mainnet.base.org'];
      else if (Number(chainId) === 42161) params.rpcUrls = ['https://arb1.arbitrum.io/rpc'];
      else params.rpcUrls = ['https://eth.llamarpc.com'];
      await provider.request({ method: 'wallet_addEthereumChain', params: [params] });
      state.chainId = Number(chainId);
      await refreshWallet();
      return;
    }
    throw err;
  }
  state.chainId = Number(chainId);
  await refreshWallet();
}

async function connect() {
  const provider = await ensureProvider();
  const accounts = await provider.request({ method: 'eth_requestAccounts' });
  if (!accounts || !accounts.length) throw new Error('No accounts returned by the wallet.');
  state.account = accounts[0];
  const chainIdHex = await provider.request({ method: 'eth_chainId' });
  state.chainId = Number(chainIdHex);
  state.walletKind = await detectWalletKind(state.account);
  await refreshWallet();
}

async function refreshWallet() {
  if (!state.account) return;
  setHidden('walletInfo', false);
  setText('walletAddress', shorten(state.account));
  const info = chainInfo(state.chainId);
  setText('walletChain', info ? info.name : 'Chain ' + (state.chainId ?? 'unknown'));
  setText('walletKind', state.walletKind ? state.walletKind.label : '');
  setText('walletAdvice', state.walletKind ? state.walletKind.advice : '');
  const addressEl = $('walletAddress');
  if (addressEl) addressEl.title = state.account;
  updateCreateSummary();
}

function updateCreateSummary() {
  const summary = $('createSummary');
  if (!summary) return;
  if (!state.draft) { summary.textContent = 'Load a draft in step 1 first.'; return; }
  if (!state.account) { summary.textContent = 'Connect a wallet in step 2 first.'; return; }
  const info = chainInfo(state.chainId) || { name: 'this network' };
  summary.textContent = 'Ready to create ' + (state.draft.isOpenBounty ? 'an open' : 'a solo') + ' bounty for ' + state.draft.amount + ' ETH on ' + info.name + '.';
  const createButton = $('createBounty');
  if (createButton) createButton.disabled = !(state.walletKind && state.walletKind.canCreate);
}

/** Escape HTML then render a tiny safe subset of markdown (bold, italic, code, links, lists, line breaks). */
function renderMarkdownLite(text) {
  const esc = String(text || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let out = esc
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\n{2,}/g, '\n\n');
  // wrap dash/asterisk bullet runs in <ul>
  out = out.replace(/(?:^|\n)((?:[ \t]*[-*][ \t]+[^\n]+\n?)+)/g, (m, block) => {
    const items = block.trim().split('\n').map((l) => '<li>' + l.replace(/^[ \t]*[-*][ \t]+/, '') + '</li>').join('');
    return '\n<ul>' + items + '</ul>';
  });
  return out.replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
}

async function loadDraft() {
  const input = $('draftInput');
  if (!input) return;
  let raw = input.value.trim();
  if (!raw) { setStatus('draftStatus', 'Paste a draft URL first.'); return; }
  const cidMatch = raw.match(/(?:ipfs\/|\/d\/)(baf[a-z0-9]+)|((?:baf[A-Za-z0-9]+|[A-Za-z0-9]{46,59}))/i);
  const cid = (cidMatch && (cidMatch[1] || cidMatch[2])) || raw;
  setStatus('draftStatus', 'Fetching draft ' + cid + '\u2026');
  const gateways = [
    'https://gateway.pinata.cloud/ipfs/',
    'https://ipfs.io/ipfs/',
    'https://dweb.link/ipfs/',
    'https://cloudflare-ipfs.com/ipfs/',
  ];
  let lastError = null;
  for (const gateway of gateways) {
    try {
      const res = await fetch(gateway + cid);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      state.draft = {
        title: String(json.title || 'Untitled bounty'),
        description: String(json.description || ''),
        amount: String(json.amount || '0'),
        chain: String(json.chain || 'base'),
        isOpenBounty: Boolean(json.isOpenBounty),
      };
      renderDraft();
      setStatus('draftStatus', 'Draft loaded via ' + new URL(gateway).host + '.');
      return;
    } catch (err) { lastError = err; }
  }
  setStatus('draftStatus', 'Could not load draft: ' + (lastError ? lastError.message : 'unknown error'));
}

function renderDraft() {
  const draft = state.draft;
  if (!draft) return;
  setHidden('draftCard', false);
  setText('draftTitleValue', draft.title);
  setHTML('draftDescription', renderMarkdownLite(draft.description));
  setText('draftAmount', draft.amount + ' ETH');
  setText('draftChain', draft.chain);
  const badge = $('draftBadge');
  if (badge) badge.textContent = draft.isOpenBounty ? 'open bounty' : 'solo bounty';
  updateCreateSummary();
}

function confirmDialog(message) {
  return new Promise((resolve) => {
    const dialog = $('confirmDialog');
    const yes = $('confirmYes');
    const no = $('confirmNo');
    if (!dialog || !yes || !no) return resolve(true);
    setText('confirmMessage', message);
    setHidden('confirmDialog', false);
    const done = (value) => {
      setHidden('confirmDialog', true);
      yes.removeEventListener('click', ok);
      no.removeEventListener('click', cancel);
      resolve(value);
    };
    const ok = () => done(true);
    const cancel = () => done(false);
    yes.addEventListener('click', ok);
    no.addEventListener('click', cancel);
  });
}

function humanError(err) {
  const data = err && err.data && (err.data.data || err.data);
  if (typeof data === 'string' && data.startsWith('0x')) {
    const selector = data.slice(0, 10);
    if (KNOWN_ERRORS[selector]) return KNOWN_ERRORS[selector];
    return 'Contract reverted with ' + selector;
  }
  if (err && err.code === 4001) return 'Transaction rejected in wallet.';
  return (err && err.message) ? err.message : 'Unknown error';
}

async function createBounty() {
  if (!state.draft || !state.account) return;
  const info = chainInfo(state.chainId);
  if (!info) { setStatus('createStatus', 'Unsupported chain. Switch to Base, Arbitrum, or Mainnet.'); return; }
  try {
    const minHex = await ethCall(info.v3, encodeFunction('MIN_BOUNTY_AMOUNT()', []));
    const minWei = decodeUint256(minHex, 0);
    const wei = parseEthToWei(state.draft.amount);
    if (minWei > 0n && wei < minWei) {
      setStatus('createStatus', 'MinimumBountyNotMet \u2014 this draft funds ' + state.draft.amount + ' ETH but PoidhV3 requires at least ' + formatEth(minWei) + ' on ' + info.name + '.');
      return;
    }
  } catch { /* view call unavailable; let the tx surface the error */ }
  const sig = state.draft.isOpenBounty ? 'createOpenBounty(string,string)' : 'createSoloBounty(string,string)';
  const data = encodeFunction(sig, [state.draft.title, state.draft.description]);
  const valueWei = state.draft.amount.replace(/\s/g, '');
  let valueHex;
  try { valueHex = '0x' + parseEthToWei(valueWei).toString(16); }
  catch { setStatus('createStatus', 'Invalid amount in draft.'); return; }

  const ok = await confirmDialog('Create ' + (state.draft.isOpenBounty ? 'an open' : 'a solo') + ' bounty named "' + state.draft.title + '" and fund it with ' + state.draft.amount + ' ETH on ' + info.name + '.');
  if (!ok) return;

  setStatus('createStatus', 'Sending transaction\u2026');
  const chainAtSend = state.chainId;
  try {
    await sendCall(info.v3, data, valueHex);
    const beforeHex = await ethCall(info.v3, encodeFunction('bountyCounter()', []));
    const before = Number(decodeUint256(beforeHex, 0));
    setStatus('createStatus', 'Waiting for the bounty to appear\u2026');
    let onchainId = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const afterHex = await ethCall(info.v3, encodeFunction('bountyCounter()', []));
        const after = Number(decodeUint256(afterHex, 0));
        if (after > before) { onchainId = after - 1; break; }
      } catch { /* keep polling */ }
    }
    if (onchainId !== null) {
      const link = $('createResultLink');
      if (link) {
        link.href = bountyUrl(chainAtSend, onchainId);
        link.textContent = 'View on poidh \u2014 bounty #' + frontendId(chainAtSend, onchainId) + ' (on-chain #' + onchainId + ')';
      }
      setHidden('createResult', false);
      setStatus('createStatus', 'Bounty created on-chain as #' + onchainId + '.');
      if (state.draft) state.draft.onchainId = BigInt(onchainId);
      const manageInput = $('manageInput');
      if (manageInput) manageInput.value = String(onchainId);
    } else {
      setStatus('createStatus', 'Transaction sent. The bounty did not appear before polling timed out.');
    }
  } catch (err) {
    setStatus('createStatus', humanError(err));
  }
}

async function loadBounty() {
  const input = $('manageInput');
  if (!input) return;
  const raw = input.value.trim();
  const match = raw.match(/(\d+)\s*$/);
  if (!match) { setStatus('manageStatus', 'Enter a bounty URL or numeric on-chain ID.'); return; }
  const id = BigInt(match[1]);
  const info = chainInfo(state.chainId);
  if (!info) { setStatus('manageStatus', 'Switch to Base, Arbitrum, or Mainnet first.'); return; }

  try {
    const data = await ethCall(info.v3, encodeFunction('bounties(uint256)', [id]));
    const [bId, issuer, name, description, amount, claimer] = decodeTuple(data, ['uint256', 'address', 'string', 'string', 'uint256', 'address']);
    state.bounty = { id, issuer, name, description, amount, claimer };
    setHidden('bountyCard', false);
    setText('bountyName', name);
    setText('bountyDescription', description);
    setText('bountyAmount', formatEth(amount));
    setText('bountyIssuer', shorten(issuer));
    setText('bountyClaimer', claimer === '0x0000000000000000000000000000000000000000' ? '\u2014' : shorten(claimer));
    const badge = $('bountyBadge');
    if (badge) badge.textContent = claimer !== '0x0000000000000000000000000000000000000000' ? 'accepted' : 'active';
    const issuerEl = $('bountyIssuer');
    if (issuerEl) issuerEl.title = issuer;
    await loadClaims(id, info);
    await loadVoting(id, info);
    setStatus('manageStatus', '');
  } catch (err) {
    setStatus('manageStatus', 'Could not read bounty: ' + humanError(err));
  }
}

async function loadClaims(bountyId, info) {
  const claims = [];
  for (let index = 0; index < 64; index++) {
    try {
      const claimIdHex = await ethCall(info.v3, encodeFunction('bountyClaims(uint256,uint256)', [bountyId, index]));
      const claimId = decodeUint256(claimIdHex, 0);
      if (index > 0 && (claimId === 0n || claimId === claims[claims.length - 1]?.id)) break;
      const claimData = await ethCall(info.v3, encodeFunction('claims(uint256)', [claimId]));
      const [cId, issuer, bId, bountyIssuer, name, description, , accepted] = decodeTuple(claimData, ['uint256', 'address', 'uint256', 'address', 'string', 'string', 'uint256', 'bool']);
      claims.push({ id: claimId, issuer, name, description, accepted });
    } catch { break; }
  }
  state.claims = claims;
  const list = $('claimsList');
  if (!list) return;
  list.textContent = '';
  claims.forEach((claim) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'claim-name';
    name.textContent = '#' + claim.id + ' ' + claim.name;
    const claimant = document.createElement('span');
    claimant.textContent = shorten(claim.issuer);
    claimant.title = claim.issuer;
    const badge = document.createElement('span');
    badge.className = 'pill';
    badge.textContent = claim.accepted ? 'accepted' : 'open';
    const action = document.createElement('button');
    action.className = 'btn ghost small';
    action.textContent = claim.accepted ? 'View' : 'Accept claim';
    action.type = 'button';
    action.addEventListener('click', () => acceptClaim(claim));
    li.append(name, claimant, badge, action);
    list.appendChild(li);
  });
}

async function acceptClaim(claim) {
  if (!state.bounty || !state.account) { setStatus('manageStatus', 'Connect a wallet first.'); return; }
  const info = chainInfo(state.chainId);
  if (!info) return;
  let external = false;
  try {
    const extHex = await ethCall(info.v3, encodeFunction('everHadExternalContributor(uint256)', [state.bounty.id]));
    external = decodeUint256(extHex, 0) !== 0n;
  } catch { /* view unavailable; assume solo semantics */ }
  if (external) {
    const nominated = await confirmDialog('This bounty has external contributors: PoidhV3 does not allow direct acceptance. Nominate claim #' + claim.id + ' ("' + claim.name + '") for a vote instead?');
    if (!nominated) return;
    try {
      await sendCall(info.v3, encodeFunction('submitClaimForVote(uint256,uint256)', [state.bounty.id, claim.id]));
      setStatus('manageStatus', 'Nomination transaction sent.');
    } catch (err) {
      setStatus('manageStatus', humanError(err));
    }
    return;
  }
  const ok = await confirmDialog('Accept claim #' + claim.id + ' ("' + claim.name + '") on bounty #' + state.bounty.id + '. PoidhV3 will transfer the claim NFT to you (the issuer) and escrow funds to the claimant.');
  if (!ok) return;
  try {
    await sendCall(info.v3, encodeFunction('acceptClaim(uint256,uint256)', [state.bounty.id, claim.id]));
    setStatus('manageStatus', 'Accept transaction sent.');
  } catch (err) {
    setStatus('manageStatus', humanError(err));
  }
}

async function cancelBounty() {
  if (!state.bounty) return;
  const info = chainInfo(state.chainId);
  if (!info) return;
  const fromDraft = state.draft && state.draft.onchainId === state.bounty.id;
  const isOpen = fromDraft ? Boolean(state.draft.isOpenBounty) : false;
  const sig = isOpen ? 'cancelOpenBounty(uint256)' : 'cancelSoloBounty(uint256)';
  const kind = fromDraft ? (isOpen ? 'open' : 'solo') : 'solo (switch to the draft if this is an open bounty)';
  const ok = await confirmDialog('Cancel bounty #' + state.bounty.id + ' (' + kind + ') and refund the escrowed ' + formatEth(state.bounty.amount) + '.');
  if (!ok) return;
  try {
    await sendCall(info.v3, encodeFunction(sig, [state.bounty.id]));
    setStatus('manageStatus', 'Cancel transaction sent.');
  } catch (err) {
    setStatus('manageStatus', humanError(err));
  }
}

async function checkWithdraw() {
  if (!state.account) { setStatus('manageStatus', 'Connect a wallet first.'); return; }
  const info = chainInfo(state.chainId);
  if (!info) return;
  try {
    const hex = await ethCall(info.v3, encodeFunction('pendingWithdrawals(address)', [state.account]));
    setText('manageStatus', 'Withdrawable: ' + formatEth(decodeUint256(hex, 0)));
  } catch (err) {
    setStatus('manageStatus', humanError(err));
  }
}

async function withdraw() {
  if (!state.account) { setStatus('manageStatus', 'Connect a wallet first.'); return; }
  const info = chainInfo(state.chainId);
  if (!info) return;
  const ok = await confirmDialog('Withdraw all pending funds to ' + shorten(state.account) + '.');
  if (!ok) return;
  try {
    await sendCall(info.v3, encodeFunction('withdraw()', []));
    setStatus('manageStatus', 'Withdraw transaction sent.');
  } catch (err) {
    setStatus('manageStatus', humanError(err));
  }
}

async function loadVoting(bountyId, info) {
  try {
    const hex = await ethCall(info.v3, encodeFunction('bountyCurrentVotingClaim(uint256)', [bountyId]));
    const claimId = decodeUint256(hex, 0);
    const panel = $('votingPanel');
    if (!panel) return;
    if (claimId === 0n) { setHidden('votingPanel', true); return; }
    setHidden('votingPanel', false);
    setText('votingClaim', 'Claim #' + claimId + ' has been nominated for a vote.');
    const trackerHex = await ethCall(info.v3, encodeFunction('bountyVotingTracker(uint256)', [bountyId]));
    const tracker = decodeTuple(trackerHex, ['uint256', 'uint256', 'uint256', 'uint256']);
    const deadline = tracker[3];
    const deadlineDate = new Date(Number(deadline) * 1000);
    setText('votingDeadline', Number.isFinite(deadlineDate.getTime()) ? deadlineDate.toLocaleString('en-US') : deadline.toString());
    const resolveButton = $('resolveVote');
    if (resolveButton) resolveButton.disabled = Date.now() < deadlineDate.getTime();
  } catch {
    setHidden('votingPanel', true);
  }
}

async function voteClaim(support) {
  if (!state.bounty) return;
  const info = chainInfo(state.chainId);
  if (!info) return;
  const ok = await confirmDialog('Vote ' + (support ? 'YES' : 'NO') + ' on the nominated claim for bounty #' + state.bounty.id + '.');
  if (!ok) return;
  try {
    await sendCall(info.v3, encodeFunction('voteClaim(uint256,bool)', [state.bounty.id, Boolean(support)]));
    setStatus('manageStatus', 'Vote transaction sent.');
  } catch (err) {
    setStatus('manageStatus', humanError(err));
  }
}

async function resolveVote() {
  if (!state.bounty) return;
  const info = chainInfo(state.chainId);
  if (!info) return;
  const ok = await confirmDialog('Resolve the vote for bounty #' + state.bounty.id + '.');
  if (!ok) return;
  try {
    await sendCall(info.v3, encodeFunction('resolveVote(uint256)', [state.bounty.id]));
    setStatus('manageStatus', 'Resolve transaction sent.');
  } catch (err) {
    setStatus('manageStatus', humanError(err));
  }
}

function bind(id, handler) {
  const el = $(id);
  if (el) el.addEventListener('click', handler);
}

function init() {
  const exampleInput = $('draftInput');
  bind('loadDraft', loadDraft);
  bind('loadExample', () => {
    if (exampleInput) exampleInput.value = EXAMPLE_DRAFT;
    loadDraft();
  });
  bind('connectWallet', () => connect().then(refreshWallet).catch((err) => setStatus('walletStatus', humanError(err))));
  bind('connectTop', () => connect().then(refreshWallet).catch((err) => setStatus('walletStatus', humanError(err))));
  bind('switchBase', () => switchTo(8453).catch((err) => setStatus('walletStatus', humanError(err))));
  bind('switchArbitrum', () => switchTo(42161).catch((err) => setStatus('walletStatus', humanError(err))));
  bind('switchMainnet', () => switchTo(1).catch((err) => setStatus('walletStatus', humanError(err))));
  bind('createBounty', createBounty);
  bind('loadBounty', loadBounty);
  bind('cancelBounty', cancelBounty);
  bind('withdraw', withdraw);
  bind('checkWithdraw', checkWithdraw);
  bind('voteYes', () => voteClaim(true));
  bind('voteNo', () => voteClaim(false));
  bind('resolveVote', resolveVote);

  if (window.ethereum && typeof window.ethereum.on === 'function') {
    window.ethereum.on('accountsChanged', (accounts) => {
      state.account = accounts && accounts[0] ? accounts[0] : null;
      state.walletKind = null;
      if (state.account) { connect().catch(() => {}); } else { setHidden('walletInfo', true); }
    });
    window.ethereum.on('chainChanged', (chainIdHex) => {
      state.chainId = Number(chainIdHex);
      refreshWallet();
    });
  }
}

init();

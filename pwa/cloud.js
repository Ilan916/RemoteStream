// Télécommande en mode compte : commandes par le canal privé de l'appareil cible (Supabase
// Realtime), utilisable hors du Wi-Fi. Une seule télécommande active par appareil (bail) :
// le jeton du bail accompagne chaque commande et l'extension le vérifie.
// Règle de reprise : on ne prend le contrôle tout seul que si personne ne l'a ; sinon il faut
// le demander explicitement (« Prendre le contrôle »).
window.CloudRemote = (() => {
  let channel = null;
  let target = null; // { id, name }
  let controllerId = null;
  let lease = null; // { token, epoch } détenu par ce téléphone
  let control = 'none'; // 'mine' | 'other' | 'none'
  let holderName = '';
  let present = false;
  let handlers = {};

  const client = () => Auth.client;
  const leaseKey = () => `lease:${target.id}`;
  const notify = () => handlers.onState && handlers.onState({ connected: present, control, holderName, target });

  async function deviceName(id) {
    if (!id) return '';
    const { data } = await client().from('devices').select('name').eq('id', id).maybeSingle();
    return data ? data.name : '';
  }

  // Bail actuel → état du contrôle. Le jeton gardé localement ne vaut que pour l'epoch en cours.
  async function readLease(autoTake) {
    const { data } = await client().from('control_leases').select('controller_device_id, epoch').eq('target_device_id', target.id).maybeSingle();
    const stored = JSON.parse(localStorage.getItem(leaseKey()) || 'null');
    if (data && data.controller_device_id === controllerId && stored && stored.epoch === data.epoch) {
      lease = stored;
      control = 'mine';
    } else if (data && data.controller_device_id && data.controller_device_id !== controllerId) {
      lease = null;
      control = 'other';
      holderName = await deviceName(data.controller_device_id);
    } else if (autoTake) {
      // Libre (ou détenu par ce téléphone sans jeton valide) : personne à évincer
      return takeControl();
    } else {
      control = 'none';
    }
    notify();
  }

  async function takeControl() {
    const { data, error } = await client().rpc('take_control', { p_target: target.id, p_controller: controllerId });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    lease = { token: row.token, epoch: row.epoch };
    localStorage.setItem(leaseKey(), JSON.stringify(lease));
    control = 'mine';
    holderName = '';
    notify();
  }

  async function start(targetDevice, controller, h) {
    stop();
    target = targetDevice;
    controllerId = controller;
    handlers = h;
    await client().realtime.setAuth();
    channel = client().channel(`device:${target.id}`, { config: { private: true, presence: { key: controllerId } } })
      .on('broadcast', { event: 'host' }, ({ payload }) => {
        if (payload && (!payload.to || payload.to === controllerId)) handlers.onMessage(payload);
      })
      .on('presence', { event: 'sync' }, () => {
        const was = present;
        present = Object.values(channel.presenceState()).flat().some((m) => m.role === 'target');
        if (present !== was) notify();
      })
      // Bail repris par une autre télécommande : jeton invalide, on prévient l'utilisateur
      .on('postgres_changes', { event: '*', schema: 'public', table: 'control_leases', filter: `target_device_id=eq.${target.id}` }, async (change) => {
        const next = change.new || {};
        if (next.controller_device_id === controllerId && lease && lease.epoch === next.epoch) return;
        if (next.controller_device_id && next.controller_device_id !== controllerId) {
          const wasMine = control === 'mine';
          lease = null;
          localStorage.removeItem(leaseKey());
          control = 'other';
          holderName = await deviceName(next.controller_device_id);
          notify();
          if (wasMine && handlers.onLost) handlers.onLost(holderName);
        } else if (!next.controller_device_id) {
          lease = null;
          control = 'none';
          notify();
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') channel.track({ role: 'controller', device: controllerId });
      });
    await readLease(true);
  }

  function stop() {
    if (channel) client().removeChannel(channel);
    channel = null;
    present = false;
    control = 'none';
  }

  // false si la commande n'est pas partie (pas le contrôle, ou canal pas prêt)
  function send(msg) {
    if (!channel || channel.state !== 'joined' || control !== 'mine' || !lease) return false;
    channel.send({ type: 'broadcast', event: 'cmd', payload: { ...msg, token: lease.token, epoch: lease.epoch, from: controllerId } });
    return true;
  }

  return {
    start,
    stop,
    send,
    takeControl,
    get active() { return !!channel; },
    get control() { return control; },
    get connected() { return present; },
    get target() { return target; },
  };
})();

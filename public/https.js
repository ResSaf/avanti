// The game's address answers over plain http as well. Until the domain itself sends such visits
// on, this does: an unencrypted page is never kept. Other hosts (a developer's machine, a
// downloaded copy) are left alone.
if(location.protocol==='http:'&&location.hostname==='avanti.proximiti.se')
  location.replace('https://'+location.host+location.pathname+location.search+location.hash)

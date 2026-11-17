<?php

use Illuminate\Support\Facades\Broadcast;

Broadcast::channel('App.Models.User.{id}', function ($user, $id) {
    return (string) $user->id === (string) $id;
});

Broadcast::channel('org.{organizationId}', function ($user, $organizationId) {
    return (string) $user->organization_id === (string) $organizationId;
});

// Module-specific broadcast channels can be registered here or via a
// dedicated channels file loaded from your ServiceProvider.

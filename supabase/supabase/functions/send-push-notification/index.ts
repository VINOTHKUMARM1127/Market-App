import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const workerToken = Deno.env.get('MARKET_WORKER_TOKEN');
  if (!workerToken || req.headers.get('Authorization') !== `Bearer ${workerToken}`) {
    return new Response('Unauthorized', { status: 401 })
  }

  try {
    const { notificationId } = await req.json();
    if (!notificationId || typeof notificationId !== 'string') {
      return new Response('Missing notification ID', { status: 400 });
    }
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    const { data: notification, error: notificationError } = await supabaseClient
      .from('notifications').select('id, user_id, title, body, metadata, type')
      .eq('id', notificationId).single();
    if (notificationError || !notification) {
      return new Response('Notification unavailable', { status: 404 });
    }

    // Fetch tokens for the user
    const { data: tokens, error: tokensError } = await supabaseClient
      .from('push_tokens')
      .select('token')
      .eq('user_id', notification.user_id)
      .neq('token', 'simulated_token_for_expo_go')

    if (tokensError) {
      throw tokensError
    }

    if (!tokens || tokens.length === 0) {
      return new Response(
        JSON.stringify({ message: 'No push tokens found for user' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      )
    }

    // Prepare messages for Expo's API
    const messages = tokens.map((t) => ({
      to: t.token,
      sound: 'default',
      title: notification.title,
      body: notification.body,
      data: { ...notification.metadata, type: notification.type, notificationId: notification.id },
    }))

    // Send to Expo
    const expoResponse = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    })

    if (!expoResponse.ok) throw new Error(`Expo push returned ${expoResponse.status}`)
    const expoResult: { data?: Array<{ status: string; details?: { error?: string } }> } = await expoResponse.json()
    
    // Check for unregistered tokens to clean up
    const tokensToRemove: string[] = []
    if (expoResult.data) {
      expoResult.data.forEach((receipt, index) => {
        const token = tokens[index]?.token
        if (token && receipt.status === 'error' && receipt.details?.error === 'DeviceNotRegistered') {
          tokensToRemove.push(token)
        }
      })
    }

    // Clean up dead tokens
    if (tokensToRemove.length > 0) {
      await supabaseClient
        .from('push_tokens')
        .delete()
        .in('token', tokensToRemove)
    }

    return new Response(
      JSON.stringify({ message: 'Notifications sent', results: expoResult }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    )
  } catch (error) {
    console.error('Push notification dispatch failed', error)
    return new Response(JSON.stringify({ error: 'Push notification dispatch failed' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    })
  }
})

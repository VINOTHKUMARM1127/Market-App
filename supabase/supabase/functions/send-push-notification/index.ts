import { claimJob } from "../_shared/edge-job.ts";

Deno.serve(async (req) => {
  const job = await claimJob(req, "send-push-notification");
  if (job instanceof Response) return job;
  const { admin: supabaseClient, notificationId } = job;
  const corsHeaders = { "Cache-Control": "no-store" };
  try {
    const { data: notification, error } = await supabaseClient.from("notifications")
      .select("id, user_id, title, body, metadata, type").eq("id", notificationId).single();
    if (error || !notification) return new Response(null, { status: 404 });

    // Fetch tokens for the user
    const { data: tokens, error: tokensError } = await supabaseClient
      .from('push_tokens')
      .select('token')
      .eq('user_id', notification.user_id)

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

    if (!expoResponse.ok) return new Response(null, { status: 502 });
    const expoResult = await expoResponse.json()
    
    // Check for unregistered tokens to clean up
    const tokensToRemove: string[] = []
    if (expoResult.data) {
      expoResult.data.forEach((receipt: { status: string; details?: { error?: string } }, index: number) => {
        if (receipt.status === 'error' && receipt.details && receipt.details.error === 'DeviceNotRegistered') {
          tokensToRemove.push(tokens[index].token)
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
    return new Response(JSON.stringify({ error: 'Push delivery failed' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    })
  }
})

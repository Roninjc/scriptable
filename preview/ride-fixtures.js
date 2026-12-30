const start = Date.parse("2026-06-10T06:20:00Z")
function rideFixtures(index=0,at=start) {
  const timeseries = Array.from({length:96},(_,i)=>({
    time:new Date(Math.floor(at/3600000)*3600000+i*3600000).toISOString(),
    data:{instant:{details:{air_temperature:index===1?2:i?12:8,wind_speed:i?5:3,wind_speed_of_gust:7}},
      next_1_hours:{details:{precipitation_amount:1.2}}}
  }))
  const meta = {updated_at:new Date(at).toISOString(),radar_coverage:"ok"}
  const radar = Array.from({length:23},(_,i)=>({
    time:new Date(at+i*300000).toISOString(),
    data:{instant:{details:{precipitation_rate:[1.4,1,0.4,0.3,0.1][i] || 0}}}
  }))
  return {
    Date:class extends Date {static now(){return at}},
    keychain:new Map([["ride.oslo.points","[[59.9,10.8],[59.92,10.8]]"]]),
    request({url}) {
      if(index===2) throw Error("offline")
      if(url.includes("metalerts")) return {body:{features:[]}}
      if(url.includes("vegvesen")) return {body:{features:[{properties:{locationDescription:"Rv 4 Linderud",
        roadSurfaceTemperature:index===1?"-0.4":"6.4",measurementTime:new Date(at-600000).toISOString()}}]}}
      return {body:{properties:{meta,timeseries:url.includes("nowcast")?radar:timeseries}}}
    }
  }
}
module.exports={start,rideFixtures}

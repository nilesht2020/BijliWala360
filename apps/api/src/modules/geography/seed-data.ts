/**
 * Geography seed (SRS FR-GEO-01). Versioned: bump GEO_SEED_VERSION when the data changes; the seeder
 * upserts, so re-running never duplicates. States and union territories are complete (GST state
 * codes as in GSTINs). Districts, cities and PIN codes cover the major cities; the full India Post
 * directory is loaded through the admin CSV import (same format as GEO_SEED_CSV).
 */
export const GEO_SEED_VERSION = '2026.12-1';

export const GEO_SEED_STATES: ReadonlyArray<{
  code: string;
  name: string;
  gstStateCode: string;
  isUT: boolean;
}> = [
  { code: 'JK', name: 'Jammu and Kashmir', gstStateCode: '01', isUT: true },
  { code: 'HP', name: 'Himachal Pradesh', gstStateCode: '02', isUT: false },
  { code: 'PB', name: 'Punjab', gstStateCode: '03', isUT: false },
  { code: 'CH', name: 'Chandigarh', gstStateCode: '04', isUT: true },
  { code: 'UK', name: 'Uttarakhand', gstStateCode: '05', isUT: false },
  { code: 'HR', name: 'Haryana', gstStateCode: '06', isUT: false },
  { code: 'DL', name: 'Delhi', gstStateCode: '07', isUT: true },
  { code: 'RJ', name: 'Rajasthan', gstStateCode: '08', isUT: false },
  { code: 'UP', name: 'Uttar Pradesh', gstStateCode: '09', isUT: false },
  { code: 'BR', name: 'Bihar', gstStateCode: '10', isUT: false },
  { code: 'SK', name: 'Sikkim', gstStateCode: '11', isUT: false },
  { code: 'AR', name: 'Arunachal Pradesh', gstStateCode: '12', isUT: false },
  { code: 'NL', name: 'Nagaland', gstStateCode: '13', isUT: false },
  { code: 'MN', name: 'Manipur', gstStateCode: '14', isUT: false },
  { code: 'MZ', name: 'Mizoram', gstStateCode: '15', isUT: false },
  { code: 'TR', name: 'Tripura', gstStateCode: '16', isUT: false },
  { code: 'ML', name: 'Meghalaya', gstStateCode: '17', isUT: false },
  { code: 'AS', name: 'Assam', gstStateCode: '18', isUT: false },
  { code: 'WB', name: 'West Bengal', gstStateCode: '19', isUT: false },
  { code: 'JH', name: 'Jharkhand', gstStateCode: '20', isUT: false },
  { code: 'OD', name: 'Odisha', gstStateCode: '21', isUT: false },
  { code: 'CG', name: 'Chhattisgarh', gstStateCode: '22', isUT: false },
  { code: 'MP', name: 'Madhya Pradesh', gstStateCode: '23', isUT: false },
  { code: 'GJ', name: 'Gujarat', gstStateCode: '24', isUT: false },
  { code: 'DH', name: 'Dadra and Nagar Haveli and Daman and Diu', gstStateCode: '26', isUT: true },
  { code: 'MH', name: 'Maharashtra', gstStateCode: '27', isUT: false },
  { code: 'KA', name: 'Karnataka', gstStateCode: '29', isUT: false },
  { code: 'GA', name: 'Goa', gstStateCode: '30', isUT: false },
  { code: 'LD', name: 'Lakshadweep', gstStateCode: '31', isUT: true },
  { code: 'KL', name: 'Kerala', gstStateCode: '32', isUT: false },
  { code: 'TN', name: 'Tamil Nadu', gstStateCode: '33', isUT: false },
  { code: 'PY', name: 'Puducherry', gstStateCode: '34', isUT: true },
  { code: 'AN', name: 'Andaman and Nicobar Islands', gstStateCode: '35', isUT: true },
  { code: 'TS', name: 'Telangana', gstStateCode: '36', isUT: false },
  { code: 'AP', name: 'Andhra Pradesh', gstStateCode: '37', isUT: false },
  { code: 'LA', name: 'Ladakh', gstStateCode: '38', isUT: true },
];

/** state_gst_code,district,city,pin_code,lat,lng */
export const GEO_SEED_CSV = `state_gst_code,district,city,pin_code,lat,lng
01,Srinagar,Srinagar,190001,34.0837,74.7973
01,Jammu,Jammu,180001,32.7266,74.8570
02,Shimla,Shimla,171001,31.1048,77.1734
02,Kangra,Dharamshala,176215,32.2190,76.3234
03,Ludhiana,Ludhiana,141001,30.9010,75.8573
03,Amritsar,Amritsar,143001,31.6340,74.8723
03,Jalandhar,Jalandhar,144001,31.3260,75.5762
03,Sahibzada Ajit Singh Nagar,Mohali,160055,30.7046,76.7179
04,Chandigarh,Chandigarh,160017,30.7333,76.7794
05,Dehradun,Dehradun,248001,30.3165,78.0322
05,Haridwar,Haridwar,249401,29.9457,78.1642
06,Gurugram,Gurugram,122001,28.4595,77.0266
06,Faridabad,Faridabad,121001,28.4089,77.3178
06,Panipat,Panipat,132103,29.3909,76.9635
06,Sonipat,Sonipat,131001,28.9931,77.0151
07,New Delhi,New Delhi,110001,28.6139,77.2090
07,South Delhi,Saket,110017,28.5245,77.2066
07,North West Delhi,Rohini,110085,28.7383,77.0822
08,Jaipur,Jaipur,302001,26.9124,75.7873
08,Jodhpur,Jodhpur,342001,26.2389,73.0243
08,Udaipur,Udaipur,313001,24.5854,73.7125
08,Kota,Kota,324001,25.2138,75.8648
08,Ajmer,Ajmer,305001,26.4499,74.6399
09,Lucknow,Lucknow,226001,26.8467,80.9462
09,Kanpur Nagar,Kanpur,208001,26.4499,80.3319
09,Gautam Buddh Nagar,Noida,201301,28.5355,77.3910
09,Gautam Buddh Nagar,Greater Noida,201310,28.4744,77.5040
09,Ghaziabad,Ghaziabad,201001,28.6692,77.4538
09,Agra,Agra,282001,27.1767,78.0081
09,Varanasi,Varanasi,221001,25.3176,82.9739
09,Prayagraj,Prayagraj,211001,25.4358,81.8463
09,Meerut,Meerut,250001,28.9845,77.7064
10,Patna,Patna,800001,25.5941,85.1376
10,Gaya,Gaya,823001,24.7914,85.0002
10,Muzaffarpur,Muzaffarpur,842001,26.1209,85.3647
11,Gangtok,Gangtok,737101,27.3389,88.6065
12,Papum Pare,Itanagar,791111,27.0844,93.6053
13,Kohima,Kohima,797001,25.6751,94.1086
13,Dimapur,Dimapur,797112,25.9091,93.7266
14,Imphal West,Imphal,795001,24.8170,93.9368
15,Aizawl,Aizawl,796001,23.7271,92.7176
16,West Tripura,Agartala,799001,23.8315,91.2868
17,East Khasi Hills,Shillong,793001,25.5788,91.8933
18,Kamrup Metropolitan,Guwahati,781001,26.1445,91.7362
18,Dibrugarh,Dibrugarh,786001,27.4728,94.9120
19,Kolkata,Kolkata,700001,22.5726,88.3639
19,Howrah,Howrah,711101,22.5958,88.2636
19,Paschim Bardhaman,Durgapur,713201,23.5204,87.3119
19,Paschim Bardhaman,Asansol,713301,23.6739,86.9524
19,Darjeeling,Siliguri,734001,26.7271,88.3953
20,Ranchi,Ranchi,834001,23.3441,85.3096
20,Purbi Singhbhum,Jamshedpur,831001,22.8046,86.2029
20,Dhanbad,Dhanbad,826001,23.7957,86.4304
20,Bokaro,Bokaro Steel City,827001,23.6693,86.1511
21,Khordha,Bhubaneswar,751001,20.2961,85.8245
21,Cuttack,Cuttack,753001,20.4625,85.8830
21,Sundargarh,Rourkela,769001,22.2604,84.8536
22,Raipur,Raipur,492001,21.2514,81.6296
22,Durg,Bhilai,490001,21.1938,81.3509
22,Bilaspur,Bilaspur,495001,22.0797,82.1409
23,Indore,Indore,452001,22.7196,75.8577
23,Bhopal,Bhopal,462001,23.2599,77.4126
23,Jabalpur,Jabalpur,482001,23.1815,79.9864
23,Gwalior,Gwalior,474001,26.2183,78.1828
24,Ahmedabad,Ahmedabad,380001,23.0225,72.5714
24,Surat,Surat,395003,21.1702,72.8311
24,Vadodara,Vadodara,390001,22.3072,73.1812
24,Rajkot,Rajkot,360001,22.3039,70.8022
24,Gandhinagar,Gandhinagar,382010,23.2156,72.6369
24,Bharuch,Ankleshwar,393001,21.6264,73.0152
24,Valsad,Vapi,396191,20.3893,72.9106
24,Kachchh,Gandhidham,370201,23.0753,70.1337
26,Daman,Daman,396210,20.3974,72.8328
26,Dadra and Nagar Haveli,Silvassa,396230,20.2766,73.0169
27,Pune,Pune,411001,18.5204,73.8567
27,Pune,Pimpri-Chinchwad,411018,18.6298,73.7997
27,Pune,Chakan,410501,18.7606,73.8636
27,Mumbai City,Mumbai,400001,18.9388,72.8354
27,Mumbai Suburban,Andheri,400053,19.1136,72.8697
27,Thane,Thane,400601,19.2183,72.9781
27,Thane,Navi Mumbai,400703,19.0330,73.0297
27,Thane,Kalyan,421301,19.2403,73.1305
27,Raigad,Panvel,410206,18.9894,73.1175
27,Nagpur,Nagpur,440001,21.1458,79.0882
27,Nashik,Nashik,422001,19.9975,73.7898
27,Chhatrapati Sambhajinagar,Chhatrapati Sambhajinagar,431001,19.8762,75.3433
27,Kolhapur,Kolhapur,416001,16.7050,74.2433
27,Solapur,Solapur,413001,17.6599,75.9064
29,Bengaluru Urban,Bengaluru,560001,12.9716,77.5946
29,Bengaluru Urban,Whitefield,560066,12.9698,77.7500
29,Mysuru,Mysuru,570001,12.2958,76.6394
29,Dharwad,Hubballi,580020,15.3647,75.1240
29,Dakshina Kannada,Mangaluru,575001,12.9141,74.8560
29,Belagavi,Belagavi,590001,15.8497,74.4977
30,North Goa,Panaji,403001,15.4909,73.8278
30,South Goa,Margao,403601,15.2832,73.9862
30,South Goa,Vasco da Gama,403802,15.3860,73.8440
31,Lakshadweep,Kavaratti,682555,10.5593,72.6358
32,Ernakulam,Kochi,682001,9.9312,76.2673
32,Thiruvananthapuram,Thiruvananthapuram,695001,8.5241,76.9366
32,Kozhikode,Kozhikode,673001,11.2588,75.7804
32,Thrissur,Thrissur,680001,10.5276,76.2144
33,Chennai,Chennai,600001,13.0827,80.2707
33,Coimbatore,Coimbatore,641001,11.0168,76.9558
33,Madurai,Madurai,625001,9.9252,78.1198
33,Tiruchirappalli,Tiruchirappalli,620001,10.7905,78.7047
33,Kancheepuram,Sriperumbudur,602105,12.9675,79.9419
33,Tiruppur,Tiruppur,641601,11.1085,77.3411
33,Salem,Salem,636001,11.6643,78.1460
33,Krishnagiri,Hosur,635109,12.7409,77.8253
34,Puducherry,Puducherry,605001,11.9416,79.8083
35,South Andaman,Sri Vijaya Puram,744101,11.6234,92.7265
36,Hyderabad,Hyderabad,500001,17.3850,78.4867
36,Rangareddy,Gachibowli,500032,17.4401,78.3489
36,Medchal-Malkajgiri,Secunderabad,500003,17.4399,78.4983
36,Warangal,Warangal,506002,17.9689,79.5941
37,Visakhapatnam,Visakhapatnam,530001,17.6868,83.2185
37,NTR,Vijayawada,520001,16.5062,80.6480
37,Guntur,Guntur,522001,16.3067,80.4365
37,Tirupati,Tirupati,517501,13.6288,79.4192
37,Sri Potti Sriramulu Nellore,Nellore,524001,14.4426,79.9865
38,Leh,Leh,194101,34.1526,77.5771
38,Kargil,Kargil,194103,34.5539,76.1349
`;
